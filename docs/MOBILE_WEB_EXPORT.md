# Mobile version of the HTML export

The 3D tab's **Web export** has a **Project name** field, which is required. It names every file:
`<name>.html`, `<name>.zip`, `<name>-mobile.html`. Skies, texture compression and floors apply
to both versions. Below that are two sections.

## Desktop version

The export as before: **Folder ZIP** or **Single portable HTML**. With **Also export a mobile
version with it** ticked:
- **Single portable HTML:** two files download, `<name>.html` and `<name>-mobile.html`. Browsers
  may ask once to allow the second download. If it was blocked, a
  **Mobile file not downloaded? Download …** button saves it.
- **Folder ZIP:** `<name>-mobile.html` is inside the ZIP, using the same `ui/` and `objects/`
  files as the desktop page. A phone can't load those folders from its own storage, so this page
  only works when the folder is opened from a web address. To put the scene on a phone, use the
  Mobile version section.

## Mobile version

- **Generate type:** Single HTML file. Everything is in one file: no other files, server or
  internet needed.
- **URL:**
  - **No:** `<name>.html` downloads to your Downloads folder. Send it to the phone (USB, Drive,
    e-mail, a chat app) and open it in Chrome on Android. It works with Wi-Fi and data off. The
    iPhone Files preview does not run the 3D viewer.
  - **Yes:** the app saves `<name>.html` into the **network folder**, replacing a page of the
    same name, and shows:
    ```
    URL : file://fileserver/projects/network/file/building.html
    Path : S:\network\file\building.html
    ```
    Both have a **Copy** button. Paste the URL in a browser on any computer on the network.

**Network folder** (shown when URL is Yes) sets where pages are saved:
- **Folder on the network:** a mapped drive (`S:\network\file`) or a network path
  (`\\server\share\file`). It is saved in the workspace (`web_publish.json`).
- **URL base** (optional): leave it empty for `file://` links. A mapped drive is turned into its
  `\\server\share` form for the link (Windows `WNetGetConnection`). That way the link opens on
  every computer on the network, whatever drive letter each one uses for the share. If a web
  server publishes the folder, enter its address (e.g. `http://192.168.1.20/file`) to get
  `http://` links instead.

Saving to the network folder is offered only to the browser on the computer running Road Agent.
The file is written as `<name>.html.part` first and then renamed, so nobody opens a half-written
page.

Note: browsers open `file://` links to network shares on computers that can reach the share,
such as Windows PCs on the LAN. A phone on another network can't reach the share, so it needs the
file itself (URL: No) or a web server's address (URL base).

## How it works

The mobile page uses the same viewer as the desktop page. It adds a flag
(`window.__roadMobile`), a phone stylesheet, and the module `ui/web-mobile.js`, which is embedded
in the export like the other viewer modules.

## A lighter scene for phones

A phone gives a browser page roughly 1 to 1.5 GB, and less on older phones. The single mobile file
(**Mobile version** section, or **Single portable HTML** with **Also export a mobile version**)
is therefore made from a lighter copy of the scene. The desktop file is built exactly as before,
and the live scene is not touched. `ui/web-mobile-lite.js` does this:

- **Meshes.** Meshes of 4,000 vertices or more are simplified with meshoptimizer, only as far as
  no surface moves more than 3 mm. Outlines are locked, so neighbouring pieces still meet. Plants
  and road layers are kept as they are. Flat or finely divided surfaces lose most of their
  triangles; curved detail is kept.
- **Selectable building LOD pairs.** Where a selectable object has one unambiguous object root and
  at least one simplified mesh, the mobile file keeps its original full-detail subtree and adds a
  low-detail sibling that reuses the same materials and textures. The viewer renders full detail
  inside the existing visibility scope, keeps the low proxy in a 3 m frustum/distance grace shell,
  and hides both beyond it. The logical building remains one selectable/searchable object. Objects
  with nested selectable roots or without a usable simplified mesh retain the existing export path.
  This is paired geometry, not streaming: both representations are embedded and decoded at open.
  It can increase file size and memory use; measure the generated file and Android memory before
  using it on very large scenes.
- **Images.** JPEGs and opaque PNGs larger than 1024 px are made 1024 px, building images included.
  PNGs with transparency are kept, because they may hold packed height data. GPU-compressed (KTX2)
  images are kept too, because they are already small in memory.
- **Plants.** Each plant leaves out its full-detail level, and its next level is shown up close.
  Its distances for the levels after that stay the same.

After the export, the note says what was made lighter and about how much memory a phone needs to
open the file (about 200 MB plus 7 times the file size). Above 900 MB, it suggests hiding layers or plants the phone version does not need.
Making the phone copy adds a little export time (35 to 50 s for a 6-million-triangle scene).

The **Folder ZIP** keeps one shared copy of the scene for both pages, so its mobile page is not made
lighter. Use the Mobile version section to put a scene on a phone.

## Baked light

For smooth phones with good shadows, bake the sky's light first with **Bake light for the phone**
(Mobile version section). The sun stays live and movable, and its shadow is drawn only when it
changes. See `docs/PHONE_BAKE.md`.

## Opening on a phone

- **Progress.** "Opening your scene…" shows a percentage while the file is read.
- **Faster decoding.** The file's embedded data is decoded with the browser's built-in base64
  decoder (a plain loop where there is none).
- **No file fingerprint.** The whole-file fingerprint for the desktop HTML cache is made only when
  a cache folder is in use.
- **Copies freed.** A phone frees each embedded part as soon as it is read, and each packed
  mesh's text as soon as it is unpacked. Once three.js has built the scene, it also frees the
  unpacked mesh arrays (three.js keeps its own copy). The desktop page keeps them, because its HTML
  cache button reads the file again.
- **Picking built on demand.** A phone builds a mesh's picking index (used for taps, the orbit
  point under the finger and walking) the first time a touch reaches that mesh, not for every
  mesh at load. The hits are the same.

Measured on a 6-million-triangle scene, opened from the file on an emulated Pixel 7 with the
processor slowed 4× to phone speed:

| | Before | After |
|---|---|---|
| File | 56.9 MB | 47.4 MB |
| Time to the scene | 49 s | 17 s |
| Page memory, peak (phone speed) | 604 MB | 403 MB |
| Page memory, peak (full speed) | 605 MB | 451 MB |
| Page memory, once open | 570 MB | 338 MB |

The desktop file of the same scene is unchanged. Its scene data matches an export made with the
previous version, apart from which textures the time-limited texture compression reached. It keeps
its HTML cache button and builds every picking index at load, as before. Its only visible change is
the percentage while it opens.

## Touch controls

| Gesture | Orbit mode | Walk mode |
|---|---|---|
| One finger drag | Orbit round the point under the finger | Look round |
| Pinch | Zoom towards the fingers (like the mouse wheel) | Zoom towards the fingers |
| Two-finger drag | Pan across the ground | Pan |
| Tap | Select a building (its info opens as a sheet) | Select a building |
| Joystick (bottom left) | — | Walk forward, back and sideways |
| ▲ / ▼ (bottom right) | — | Up and down |

The joystick and the up/down buttons press the same W/A/S/D and Q/E keys the desktop viewer
reads. That means they also work when walking inside a unit in the floor explorer. After a pinch,
lifting the fingers never counts as a tap.

## Layout

- The toolbar sits along the bottom and scrolls sideways: Walk, Reset, Buildings, Info, Light,
  Traffic, Lanes, Clip, Full, Quality. Buttons are at least 52 px tall.
- Panels (buildings, building info, lighting, clip, floors, quality) open as bottom sheets above
  the toolbar, up to 56 % of the screen, and scroll inside.
- The status line sits at the top and fades 4.5 s after it changes. The walk speed slider shows
  there in walk mode.
- Safe areas of notched phones are respected (`viewport-fit=cover`, `env(safe-area-inset-*)`).
  The page itself never scrolls or zooms. Text fields use 16 px text, so iPhones don't zoom in
  when they get focus.
- The Fullscreen button is hidden on browsers without fullscreen (iPhone Safari).

## Smoothness

**Quality** (the ⚙ button) has three levels. The phone remembers the choice, and `?quality=low`
in the address also sets it.

| Level | Resolution | Sun shadows | Plants | Colour look |
|---|---|---|---|---|
| Low | 0.75× | Off | Simplified at 45 % of the distance | Off |
| Medium | 1× | 2 cascades, 1024 px | 70 % | On |
| High | up to 1.5× | 3 cascades, 2048 px | 100 % | On |

The first time, the level is guessed from the device: Low with 3 GB of memory or less, or with
4 cores or fewer. High with 8 GB and 8 cores or more. Medium otherwise.

- **Adaptive resolution.** The resolution follows the frame rate. Every 60 frames it drops a step
  when frames take over 30 ms, and rises when they take under 17 ms, within the level's limits.
- **No redrawing while nothing moves.** The scene is drawn only while the camera moves, traffic
  runs or the screen was touched in the last 1.5 s. Otherwise, a few frames a second for animated
  water, and one a second for patches still loading. This saves battery and keeps the phone cool.
- **Out of graphics memory.** If the browser loses the WebGL context, a message offers to reload
  at Low.
- The desktop page is unchanged: the flag is off, and its shadows and resolution are as before.

## Files

- `road_texture/ui/web-mobile.js`: stylesheet, quality levels, gestures, joystick, quality
  sheet, idle throttle and adaptive resolution.
- `road_texture/ui/web-export.js`: `mobileWebHTML(html)`, the mobile switches in the viewer, and
  `buildWebHTMLBlob(…, {mobile} | {mobileOnly})`.
- `road_texture/ui/web-package.js`: `buildWebPackage(…, {mobile})` and the README text.
- `road_texture/app/web_publish.py`: the network folder setting, saving the page there, the URL
  and the path. `road_texture/ui/web-publish-ui.js`: the project name and the Mobile version
  section's folder, URL and path.
- `road_texture/ui/web-lighting.js`: `createWebShadowController(…, {count, mapSize} | {off})`.
- `road_texture/ui/web-mobile-lite.js`: the lighter phone scene (`packPhoneMeshes`,
  `lightenForPhone`) and the phone memory estimate.
- `road_texture/ui/web-picking.js`: `accelerateWebPicking(…, {lazy})`, which builds picking indexes
  on demand.
- `road_texture/ui/web-state.js`, `road_texture/ui/mesh-pack.js`: faster decoding and progress.
- Tests: `tests/web-mobile.test.mjs`, `tests/web-mobile-lite.test.mjs`, `tests/web-publish-ui.test.mjs`,
  `tests/web_publish_test.py`.
