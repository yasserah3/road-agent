# Agent media: making pictures and videos

**Last updated:** 2026-12-18 — Phases 1 and 2 built and tested; Phase 3 being built.

The Agent tab learns to make pictures and videos in three ways. Each phase is built, tested, pushed and
checked by you before the next one starts.

| Phase | What | State |
|---|---|---|
| 1 | **From the 3D scene**: every kind of picture and video of the open scene (formats with titles, times of day, weathers, all sides, before/after, 360° panoramas, time-lapses, slideshows, wipes) | Done (this file says how) |
| 2 | **Drawn from a sentence** (no scene): pictures and animations painted by code (skies, landscapes, cities, patterns, textures, diagrams, motion graphics) | Done |
| 3 | **AI picture / video models**: the Agent writes the prompt and sends it to a model on your PC (Stable Diffusion / Forge / ComfyUI) or an online service (your own key), with the 3D view as a guide | Being built |

What already existed before this work (and is kept as it is): render with passes, grade / enhance a render
(looks), the path tracer photo, camera shots (orbit, dolly, crane, spiral, vertigo, hero, flyover,
walkthrough, street drive, trailer, multicam), the Video Editor skills (assemble, cut, speed, grade,
effects, titles, audio) and the Save approval of every video.

---

## Phase 1 · from the 3D scene

Files: `road_texture/ui/agent/media.js` (the engine), `road_texture/ui/agent/skills/media_scene.js` (the
skills), one new function on the 3D view (`rta3DView.captureAt`).

### The skills

| Skill | Say for example | Makes |
|---|---|---|
| `image.poster` | “make a poster of the house with the title "Villa Sunset"”, “a square picture of the tower”, “a phone wallpaper in 4k”, “an A4 print of the view”, “a banner with the text "Opening soon"” | One picture at a format and size, drawn at that size (not cut from the screen) and refined, a title on a soft band if asked; a copy without the title too |
| `image.series` | “render the house at dawn, noon and night”, “the view at 7 am, 1 pm and 6 pm”, “every time of day”, “in clear weather, haze and fog” | One picture per time (or weather) and a sheet of them all |
| `image.sheet` | “show the house from all sides”, “a contact sheet of the tower from 8 angles and one from above”, “a grid of all my saved views” | A sheet: the object (or scene) from N sides, a top view if asked, or one picture per saved view |
| `image.compare` | “put the last two renders side by side”, “a before and after of the last render”, “golden hour and night side by side”, “split picture …”, “one over the other” | Two pictures side by side / stacked / split / diagonal, with labels; opens with the Compare slider |
| `image.panorama` | “take a 360 panorama from here”, “render a 360 photo in 8k” | A 360° equirectangular picture (2 : 1) from the camera |
| `video.timelapse` | “make a time-lapse of the day”, “a timelapse from 6 am to 10 pm of the house”, “a video of the sun moving across the sky”, “a video through all weathers” | Pictures at each hour (or weather), joined into a video with crossfades and a slow push-in |
| `video.slideshow` | “make a slideshow of the renders”, “turn the last 4 pictures into a video”, “… with the title "Our project"” | A video of this chat's pictures: Ken Burns moves, crossfades, a title |
| `video.wipe` | “make a before and after video” | A line wipes from one picture to the other and back |

Every picture is saved as a render of the chat (click it: each part is a tab, with the names given to
it). Every video is a draft in the chat with the usual Save buttons (PC, System, Content, Loading screen)
and Open in Video Editor. The time of day, the sun, the weather and the camera are put back afterwards.

### How it works

- **Sharp pictures at any size:** `rta3DView.captureAt({width, height, samples})` draws the view at that
  size (the camera's shape follows it), refined with up to 32 samples a pixel as a video frame is, and
  gives a PNG; the screen goes back to its own size after.
- **Times of day:** the sun is put where it is at that hour (the rule of “set the time to 5 pm”), the sky is
  made, then the picture taken. Words: dawn, sunrise, morning, noon, afternoon, golden hour, sunset, dusk,
  evening, blue hour, night, midnight, day (as a time: “day and night”, not “the day”), and clock times.
- **Panorama:** six square views from one point (a cube), then each pixel of the 2 : 1 picture looks up its
  direction; the view's tone mapping (AgX / ACES) and exposure are applied as on screen. Bloom and the Look
  panel are not in it.
- **Videos of pictures:** `media.js` `stillsVideo` draws each frame on a canvas (cover-fitted pictures, the
  moves eased, crossfades) and encodes it with the program's own encoder (`web-video.js recordVideo`,
  VP9 / VP8 WebM), frame by frame, so the video is smooth on any computer.

### Tests

- The Agent's test bank (1,739 sentences): 1,720 pass before and after (the same 19 old ones fail), so the
  new skills take no sentence from the old ones.
- New sentences (`plan`, nothing run): every example above goes to its skill; “render the view”, “render it
  at sunset”, “render the view in 4k”, “make a 360 video around the house”, “put the house next to the
  tower”, “make the house red” still go where they went.
- Real runs in the app (headless, the test scene House / Garage / Tower / Ground slab): see “Real runs” below.

### Real runs (2026-12-18)

| Asked | Result | Time |
|---|---|---|
| “make a square picture of the tower with the title "The Tower" and the line "Opening 2027"” | 2160 × 2160 with the title and the line under it, and a copy without them | 64 s |
| “render the house at dawn, noon and night in 720p” | 3 pictures of 1280 × 720 and a sheet | 35 s |
| “show the house from all sides and one from above” | Front / Right / Back / Left / From above and a sheet | 32 s |
| “render the scene at golden hour and at night side by side” | Golden hour beside Night, and each one as its own tab | 30 s |
| “make a before and after video” | 6 s wipe, 1920 × 1080, of the last comparison (Golden hour → Night) | 7 s |
| “make a time-lapse of the day in 8 steps” | 10 s, 1280 × 720, 06:00 → 22:00, the shadows turn with the sun | 82 s |
| “make a 360 panorama” | 4096 × 2048 | 4 s |
| “make a slideshow of the renders with the title "Agent test"” | 15 s, 1920 × 1080, 5 pictures | 20 s |

Fixed during these runs:

- The poster cut the house at the sides: the camera is now fitted to the picture's own shape (`frameFor`).
- “in 720p / 1080p / 4K” now gives a 16 : 9 picture whatever the shape of the view (`standardIn`).
- A side of the contact sheet seen through another building: the camera now checks rays to the middle and
  the corners of the object and turns round it (or goes higher) until nothing is in the way (`clearSpot`).
- “a before and after video” after a comparison used the whole side-by-side picture as “after”: it now uses
  that comparison's own two pictures and names.
- The panorama was mirrored (left and right swapped): checked against normal views facing north and east.
- A wide sheet in a 16 : 9 slideshow was cut: pictures of another shape are now shown whole over a blurred
  copy of themselves (`frameInto`).

---

## Phase 2 · drawn from a sentence

Files: `road_texture/ui/agent/paint/` (`noise.js`, `colour.js`, `describe.js`, `landscape.js`, `pattern.js`,
`cards.js`), `road_texture/ui/agent/skills/media_paint.js` (the skills), `road_texture/app/agent_paint.py`
(a drawn texture saved as a library material). Everything is drawn in the browser by code: no scene, no
internet, no model. The same sentence gives the same picture; “another one” gives a different one.

These pictures look **painted (illustrations)**, not like photos. Realistic pictures come from the 3D scene
(Phase 1) or from an AI model (Phase 3).

| Skill | Say for example | Makes |
|---|---|---|
| `paint.scene` | “draw a sunset over the sea with palm trees”, “a rainy city skyline at dusk”, “a watercolour of a lake with pine trees in autumn”, “a retro synthwave city at night”, “a desert road at noon in square format”, “… with the title "Alps"” | A picture at the format said (16 : 9 1920 × 1080 by default) |
| `paint.animate` | “make an animation of the sun setting over the mountains”, “a day to night video of a city by the sea”, “a 10 second animated video of a rainy forest”, “animate it” | A video (8 s, 1280 × 720, 30 fps): clouds, water, rain, snow, windmills, birds move; for sunset / sunrise / day to night the light changes |
| `paint.texture` | “make a seamless red brick texture”, “a marble texture in black and gold”, “wooden planks texture 2048”, “… and put it on the garage” | Colour, tiled 2 × 2, normal (OpenGL), roughness and height maps; 23 kinds |
| `paint.material` | “put it on the garage”, “save the texture as a material” | The texture as a library material, put on every slot of the objects (Undo puts them back); says when an object has no UV map |
| `paint.palette` | “a sunset colour palette”, “a palette from navy to coral”, “the palette of the last render” | A palette card with hex codes |
| `paint.title` | “a title card that says "Villa Sunset"”, “an intro animation with the title "Welcome home"” | A title card, or a video where the letters rise in |
| `paint.countdown` | “count down from 10”, “a counter from 0 to 5000 in 4 seconds” | A countdown / counter video |
| `paint.plan` | “draw a site plan of the scene”, “a plan of the house and the garage” | A plan from above: footprints, names, heights, north arrow, scale bar |

How the painter reads a sentence (`describe.js`): the hour (dawn … night, clock times), the weather (clear,
clouds, overcast, rain, storm, snow, fog), the land (sea, beach, lake, river, mountains, hills, desert, city,
forest, fields, road), trees (pine, round, palm, cactus), house, lighthouse, windmill, boats, birds, moon,
aurora, rainbow, balloons, people, stars, the season, moods (warm, cool, pastel, moody, neon, black and white,
vintage, dreamy) and the style (painted, watercolour, flat, retro). “no / without X” leaves X out.

Tests: the bank (1,739 sentences) gives the same 1,720 passes and the same 19 old failures; 34 new
sentences plan to the right skill (and “paint the house red”, “open the command palette”, “press the
generate texture button”, “turn on the fps counter”, “render the house at sunset”, “make a time-lapse of the
day”, “make a poster of the house” stay where they were). Real runs: every skill above ran in the app; a
picture takes 2–3 s, an 8 s animation 22 s, a 1024 texture with its maps 2 s.

Fixed during the runs: the spelling corrector changed words it did not know (“skyline” → “spline”,
“wooden planks” → “widen plants”, “intro” → “into”): the drawing words are now in the vocabulary;
“the sun setting” was read as a settings word; “press the floor plans button” went to the plan drawing.

## Phase 3 · AI models (after)

Planned:

- **Server** (`app/agent_genai.py`): providers you choose in a settings card — Automatic1111 / Forge
  (`/sdapi/v1/txt2img`, `img2img`, ControlNet depth), ComfyUI (a workflow JSON with the prompt and the
  pictures put in), and online services with your own key (saved in the workspace, never in the repo, sent
  only to that service). Nothing is sent anywhere unless you set it up.
- **Prompt writer**: the Agent turns the sentence (and the scene: time, weather, materials, what is in
  view) into a prompt and a negative prompt; you can see and change it.
- **From the scene**: the beauty, depth and normal passes as guides (img2img, ControlNet), so the AI keeps
  the buildings where they are.
- **Video**: a video model through ComfyUI (Stable Video Diffusion / AnimateDiff workflows), or frame by
  frame over a camera shot with the same seed.
- Tested against fake servers (as the Google Drive sign-in is), so it works before you connect a real one.
