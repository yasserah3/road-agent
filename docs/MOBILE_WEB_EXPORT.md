# Mobile version of the HTML export

3D tab → **Export web scene**. The option **Also export a mobile version (phones and tablets)** is
on by default. It adds `road-scene-mobile.html` beside `road-scene.html`.

- **Folder ZIP:** the mobile page is in the same ZIP. It uses the same `ui/` and `objects/` files
  as the desktop page, so the ZIP grows by only one small HTML file.
- **Single portable HTML:** after the export, press **Download mobile version** under the export
  note to save `road-scene-mobile.html`. It is a separate button because browsers block a second
  download the user didn't click. The file is complete on its own, with the same compressed
  textures and meshes. It is made from the same encoded scene, so it costs no extra export time.

The mobile page is the same scene and viewer as the desktop page. It adds a flag
(`window.__roadMobile`), a phone stylesheet, and the module `ui/web-mobile.js`, which is embedded
in the export like the other viewer modules.

## Opening it on a phone

A phone can't open a page together with its folders straight from a ZIP. These ways work even
when the phone is on a different network from the computer:

1. **Easiest, no server: the single file.** Export with **Single portable HTML**. Send the
   `road-scene-mobile.html` it downloads to the phone by USB cable, Google Drive, OneDrive,
   e-mail, or as a document in a chat app. On Android, open it in Chrome (Files app → the file
   → Open with Chrome). Everything is inside the one file, so no server or internet is needed.
   On an iPhone, the Files preview does not run the 3D viewer, so use way 2.
2. **A free web link (any phone, iPhone included).** On the computer, open
   https://app.netlify.com/drop and drag the extracted folder onto the page. Then open the link
   it gives you, with `/road-scene-mobile.html` added, on the phone. Without a Netlify account
   the link expires after about an hour; with a free account it stays. The scene is then on a
   public link.
3. **A temporary link from your computer.** In the extracted folder, run
   `python -m http.server 8000`. In a second window, run
   `cloudflared tunnel --url http://localhost:8000` (Cloudflare's free `cloudflared` tool, no
   account needed). Open the `https://….trycloudflare.com` address it prints, with
   `/road-scene-mobile.html` added, on the phone. Closing the two windows ends the link.

If the phone and the computer are on the same Wi-Fi, `python -m http.server 8000` alone is
enough. Then open `http://<computer's IP address>:8000/road-scene-mobile.html` on the phone.

`README.txt` in the ZIP lists the same steps.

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
  `buildWebHTMLBlob(…, {mobile})`.
- `road_texture/ui/web-package.js`: `buildWebPackage(…, {mobile})` and the README text.
- `road_texture/ui/web-lighting.js`: `createWebShadowController(…, {count, mapSize} | {off})`.
- Tests: `tests/web-mobile.test.mjs`.
