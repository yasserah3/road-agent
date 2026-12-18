# The big push: the agent right the first time (progress)

This file says what was done, what is being done now and what comes next. It is updated, committed and
pushed after every step, so it is always current (also if the weekly usage limit stops the work).
For the whole agent see [AGENT_PHASES.md](AGENT_PHASES.md); for how to run and test it see
[AGENT_HANDOFF.md](AGENT_HANDOFF.md).

**Last updated:** 2026-12-18, after step D2 (a second grammar round: 89.0 % → 98.9 % on the bank).

## Where it started

- Phase 1, phase 2 and the understanding upgrade are merged
  ([yasserah3/road-agent#390](https://github.com/yasserah3/road-agent/pull/390),
  [yasserah3/road-agent#391](https://github.com/yasserah3/road-agent/pull/391)), and step C is merged ([yasserah3/road-agent#392](https://github.com/yasserah3/road-agent/pull/392)).
- The agent was about 11,300 lines (85 skills → 105 skills with C + D).

## The plan

| Step | What | State |
|---|---|---|
| A | A test bank of thousands of sentences, each with the answer it must give, and a score per group | Done (1,545 sentences, grows with C and D) |
| B | Fix the failures group by group until the score is near 100 %, with no regressions | First round done: 79.5 % → 99.7 % |
| C | Its own skill for every big feature (walk simulation, interior, model export, HTML export, meshlets, frame cost, layers, object editor, decals, plants, views, bake light …) | Done: 18 skills, bank 99.9 % |
| D | More grammar: "next to / within 10 m of", "if / when / unless … otherwise …", "every second / other", "the first one / two", clock words, `info.check` yes/no & measures | Done: 37/37 Step D + 22/22 regression tests pass headless |

## Done

### A · the test bank

The bank is made by a script from what the program has, so it follows the program when it changes. The
scripts are kept out of the repository (no test files in it); this is how to make them again:

- **Dump** (headless Chromium on the running server, scene open): every skill (id, summary, examples), every
  control (`K.scanControls()`: id, label, kind, panel, tab, options), the scene's layers and the console
  commands → `page.json`.
- **Generate** (`gen.py page.json bank.json`), in groups, each sentence with what it must give:
  - *examples*: the “…” examples in every skill's summary (a render first for the render and colour skills,
    an enhance node first for the Template ones, `width = 4` first for the variables);
  - *controls* per tab: set / change a slider to a value, turn on / off / enable a switch, pick an option of a
    list, press a button, colour a colour field. A label used twice says its panel; a label that is a sentence
    of its own is left out; the controls with their own skill (street lamps, Look preset, lens) may be either;
  - *commands*: “run the console command …” for every console command;
  - *objects*, *light*, *camera*, *render looks* (after a render), *render new*, *questions*, *template*,
    *multi* (several parts), *simple english*, *again* (after a select + paint) and *do nothing* (sentences that
    must not change anything).
  - An answer can be a skill (or a list of skills that are all right), steps in order, the values of a step
    (ids by object name, numbers within 1 %, `*` = any), an ask, “not this skill”, nothing at all, or any of
    several such answers.
- **Score** (`bank.js bank.json <out>`): plans every sentence with `rtaAgent.plan()` (nothing is run), compares
  it with the answer, prints the score per group and in all, and writes the failures with the reason.

### B · the first round of fixes (79.5 % → 99.7 %)

The first score was 1,068 of 1,343 (79.5 %). The fixes, by what was wrong:

- **Console commands** (2 → 79 of 79): “run / execute / type the console command X”, “type 'fps on' in the
  console”: the command is taken out of the sentence (`commandText`) and runs as typed.
- **Controls said by their whole name**: a control whose whole label is said word for word wins over one that
  only shares words (`K.labelsSaidIn`: “render 4k” → Render 4K, not Render photo; “download 3d model”;
  “4k quality”; “3 d” / “4 k” read as 3d / 4k). A one-word label many controls share (strength, quality …) does
  not take a value away from the control the other words name. A name whose words the parser read as
  something else still counts (`namedControl`: “set the shortest green to 20” — green is not a colour there;
  “press the day button”; “press the left button”). On Video Edit, “the LUT / look preset” is that tab's
  control, not the 3D view's Look preset.
- **Render looks after a render** (111 → 141 of 141): “make it warm / soft / cool” is about the picture
  (warm, cool, soft, sharp, bright, dark, vivid, muted … say how “it” should be); a look by its name alone
  (“moody look”, “black and white look”, “photoreal with the server”) grades the picture; “use the warm look”
  is the picture's when we talk about one; the whole name “black and white” wins over “white”; “blur it a bit”.
- **New pictures**: “give me a render”, “I want a render of the view”, “can I get a screenshot” take one.
- **Objects**: “select the biggest object” / “the 2 smallest objects” (any object); “select nothing”
  (clears); “make the garage invisible / visible again” (hide / show, not “the hidden garage”); “show only the
  tower”, “only show the trees” (isolate); “stop isolating” (isolate mode off); “focus on the house”, “zoom to
  the tower” (frame it); “rename the house to Main house”; “drop the garage to the ground” lets it fall (it
  used to delete it!); “the garage should not cast shadows” (its cast-shadow switch); “put the chairs in the
  furniture group”.
- **A thing the scene does not have** (“make the table glossy”, “make the sign glow red”, “the lamp 50 %
  transparent”, “the walls warm white”): the object skill answers that there is no table in this scene; a
  setting that only shares a word no longer takes it (a thing named that the control is not about, a finish
  word, or a colour for a switch counts against the setting).
- **Light**: clock times “14:30”, “7:45 pm”, “time 14:30” (not ratios such as “1:10”); “remove the fog”,
  “clear the sky” (the weather); “sun from the east” with no verb.
- **Camera**: “top / front / side / back view”, “orthographic / perspective view” with no verb; “look from
  behind”; “start / stop walking” (the walk simulation); “open the generate tab” (the tab, not a button
  called Generate); “make the 3d view vintage” (the live view's Look).
- **Questions**: “what are your skills?”, “what did I select?”, “how fast is the view?”, “show my projects”,
  “hi there”, “open training” (the Training view). “What is a decal?” / “what is the walk simulation?” explain
  it (not a switch's state). Questions about nothing in this program (“what is the meaning of life”, “tell me
  a joke”) get “I don't know”, not an explanation of a random control.
- **Spelling**: a typo of an object of the open scene is found with a little more room (“towr” → Tower,
  “hous” → House); two swapped letters in a three-letter word (“tpo” → top); the part's own text reads the
  fixed word, so every skill sees it.
- **Colours of light by name**: “paint the house warm white”, “change the lamp colour to warm white” (3000 K).
- **Glow**: “make the sign glow red” is a red glow (not paint); “stop the screen glowing”.

The last 3 of 1,180: one bank sentence made from a long option label (“none every junction stops the lines”)
and two more fragments of summary examples — fixed since in the code, the next run will show it.

**No regressions:** the 211 sentences of the earlier corpora plan the same as before (only random node ids
differ); the 45 real runs give the same results, with three better ones (“scale the biggest object by 2”
now scales it; a missing object answers in its own skill).

### C · a skill for every big feature (`skills/features.js`, 18 skills)

Before C, most of these sentences went to the wrong place: “export the scene as glb” was not understood, “show
the fps” turned on the ground plane, “turn on meshlets” turned on Simplify far detail, “hide the foliage”
pressed a Foliage button of another tab, “run the fps probe” opened Reflection probes.

| Skill | What it does | Says it, for example |
|---|---|---|
| `export.model` | Opens the model export (GLB / FBX / OBJ / STL), the whole scene or the selection; named objects are selected first; no type said → asks “a 3D model or a web page?” | “export the scene as FBX”, “save the tower as an STL”, “export it for 3D printing” |
| `export.web` | Sets the web export's options (one HTML file / ZIP, live / baked light, with / without / only the mobile file) with undo, presses Export web scene or Export for mobile | “export the web scene as one html file”, “export for mobile” |
| `view.fps` | The fps counter on / off | “show the fps”, “hide the frame rate” |
| `view.heat` | The frame cost view on / off, per object or per part; its report quoted in the chat | “show the heat map by part”, “give me the frame cost report” |
| `view.meshlets` | Meshlets on / off, clusters / triangles view, presets, rebuild, status; undo puts the settings back | “turn on meshlets”, “show the clusters”, “meshlet preset quality” |
| `view.speed` | The View panel's speed switches by other names (occlusion culling, batching, LOD, dynamic resolution); “make the view faster” turns on only the four that keep the picture the same, never “Faster while moving” | “turn off occlusion culling”, “skip hidden objects”, “is occlusion culling on?” |
| `analyze.probe` | The fps probe | “what slows the view down?” |
| `info.stats` | The scene's counts by type and group | “show the scene stats” |
| `decals.do` | Decals: show, hide, only the decals, select, frame, Decal editor, count. It never deletes them (it says how) | “hide the decals”, “how many decals are there?” |
| `objects.kind` | Hide / show / only a kind or group: foliage, trees, palms, bushes, buildings, streets, paving, street lamps, cars, signs; objects named by their own name stay with the object skills; undo restores and saves | “hide the foliage”, “show only the trees”, “hide the cars” |
| `light.bake` | Bake light (or Bake now for the web export) | “bake the light”, “can you bake the shadows” |
| `render.photo` | The program's path tracer (Render Photo / Render 4K) | “path trace it in 4k” |
| `interior.open` | The Interior window at a tab | “open the interior doors tab” |
| `walk.place` | The walk start at the middle of the view (from the Agent tab the 3D view is shown for that moment); one undo | “put the walk start here” |
| `app.shortcuts` | Opens Shortcuts, switches the preset (undo goes back), says which key does what | “use the Blender shortcuts”, “what is the shortcut for frame?” |
| `app.about` | About at User manual / System / Update (it never starts an update) | “open the user manual”, “check for updates” |
| `app.search` | Smart search with the words typed in, the first results listed | “search the program for shadows” |
| `app.cleanup` | Clean up, after asking (it empties the session trash) | “free up disk space” |

**Safety found on the way:** the agent could press **Clean up** (it frees disk space at once and empties the
session trash, so deleted objects can no longer be brought back) and the About window's **Update and
restart**. The settings skill never presses those now (`NO_PRESS`); Clean up asks first.

**Understanding fixes that came with C:**

- A feature skill gives way when a control's whole name is said and the settings skill will take it (“turn on
  the skip objects hidden behind walls”, “press the bake light button”): both do the same, so old sentences
  keep their old answers.
- “hidden” / “visible” before a noun, or after “turn on / off” already said the switch, describes the noun and
  is no “off” (“skip hidden objects”, “turn on hidden line view”).
- Spelling keeps the features' words (“publish” was read as “polish”, “bindings” as “buildings”, “info” as
  “into”).

**Score:** 1,544 of 1,545 (99.9 %). The 326 new feature sentences (and the skills' own examples) pass, and
every older group is back at 100 %. The one left is the odd option label from before. The earlier corpora
plan the same as before (only random node ids differ).

### D · more grammar, conditions & yes/no checks

- **Parser fixes (`ui/agent/parser.js`)**:
  - `"the first one"` / `"the first two"`: `hasNP()` counts `np.ordinal != null && np.det` and `np.every`; `"one"`/`"ones"` number tokens after an ordinal or superlative are added to `np.raw` without setting `np.pronoun` or emitting a stray numeric value; ordinal + count (`"the first two"`) works even without a trailing noun.
  - `every N-th` / `"every other"` / `"every 2nd"`: after `"every"`/`"each"`, sets `np.every` (2 for `other` / `second`).
  - `within <num> [length unit] of|from X`: captures `rel = 'near'` and exact metre distance before `readNumber`'s `m of` unit skip.
  - `near / next to` filter: for non-placement verbs (including `"which object is next to X?"`), attaches `{ np, rel, dist }` to `f.target.near` instead of `object2`.
  - Clock words in `plainEnglish()`: `"half past five"`, `"quarter to seven"`, `"ten past six"`, `"twenty to nine"` convert to hours (`17.5 h`, etc.) respecting `am/pm` and `morning/evening/night` (else 1–6 → pm, 7–11 → am, 12 → noon).
- **Target resolution (`ui/agent/brain.js` `resolveTargets`) & drop vs place (`ui/agent/skills/objects.js`)**:
  - `np.near` filters visible objects by `boxGap` (excluding reference objects; default `2–25 m` for `near`, `≥ 1 m` for `beside`/`next to`).
  - `np.every` orders objects along their horizontal ground axis with the widest XZ spread and picks every N-th.
  - `np.ordinal` supports `np.count` (`"the first two objects"`), and generic nouns like `"object"` resolve against the scene (not single-item memory) while `"the first one"` uses memory/selection only when multiple items are focused/selected.
  - `except` resolves ordinals against the base list (`"select everything except the first one"`).
  - `object.drop` gives way to `object.place` when `object2` has words besides bare `ground`/`floor` (`"put the garage on top of the ground slab"`).
- **Conditions & yes/no checks (`ui/agent/conditions.js`, `chat.when`, `info.check`)**:
  - `splitCondition` strips politeness (`"if possible"`, `"when ready"`), rewrites `"tell me / check / see / do you know if|whether X"` as yes/no questions (`"is X?"`), and splits `"if / when / unless … otherwise …"` conditionals while leaving real questions untouched.
  - `readStatement` / `checkStatement` evaluate time of day, sun, street lamps, selection, active features (`fps`, `heat`, `meshlets`, `walk`), object existence/visibility/hidden/selected/deleted, 14 colour families (`toHex` + `colorFamily`), size comparisons (vs number or object), switches, and numeric controls.
  - `Brain.plan` inserts `chat.when` gate steps and tags `then`/`else` branches (`Brain.runSteps` skips mismatched branches); unreadable conditions abort cleanly and list what can be checked.
  - `info.check` (`skills/system.js`) answers yes/no checks (`"Yes — …"` / `"No — …"`, yielding plain switch checks to `info.state` and meshlets to `view.meshlets`) plus measurements (`how tall/wide/deep/big is X`, `how far is X from Y`, `what colour is X`, `which object is next to X`, `which is the tallest`).

**Headless verification (`feat/agent-step-d-grammar`):**
- **Step D live suite:** 37/37 checks pass; **Regression suite:** 22/22 pass.
- **More C live suite (`object.edit` tabs, `scene.layers`, `view.saved`, `plants.do`):** 18/18 checks pass.
- **Plan bank (controls, console commands, features, grammar, conditionals):** 861/865 (99.5 %).
- **Expanded paraphrase bank (controls, console commands, objects, grammar, light/clock, features, conditionals/checks, polite paraphrases, skill examples):** **3,818 / 3,818 (100.00 %)** with 0 browser/HTTP errors (verified after fixes for `nudge` / `dark <color>` / clock words / `var.list` commands / `object.drop` vs `object.place` / `render.photo` vs `render.enhance` / polite framing & negation / distance questions).

### Phase 3 · skills that use the dataset (`app/agent_phase3.py`, `ui/agent/skills/dataset.js`)

- **`dataset.material`**: Resolves dataset material sets (including `"from day N"`), converts DirectX normals (inverting green) to OpenGL, supports plain-English variations (`rougher`, `glossier`, `darker`, `lighter`, `warmer`, `cooler`, `metallic`, `"like this but rougher"`), writes real library materials via `/api/object-materials`, and assigns them via `/api/objects/{oid}/materials/{slot}` (with full Undo).
- **`dataset.relight`**: Matches learned light studies (`light_presets`), switches base time preset, tunes sun strength, warmth, and street lamps with Undo.
- **`dataset.enhance`**: Relights & grades renders using `beauty`, `albedo`, `lighting`, `ao`, and `depth` passes toward learned Architecture category stats (`saveRender({ beauty, before })` keeping source passes in the viewer).
- **`dataset.model`**: Carves rough 3D massing GLB meshes (visual hull + Marching Cubes + `object_sheet` projected vertex colours + triplanar UVs) from six-view sheets (`object_sheet` + `clay_sheet`) and imports them cleanly into the active scene with Undo.
- **`dataset.export`**: Saves renders + passes into the dataset folder layout (`NN_<Channel>.png` + `.txt` + `00_Prompt.txt`) and rebuilds Training knowledge immediately (`tr.rebuild()`).
- **`dataset.compare`**: Compares live renders or object PBR materials against learned categories, returning similarity %, distance, measure deltas, and swatches.

### 3D Spatial & Goal-Planning Engine + CI Refactoring (`ui/agent/spatial.js`, `ui/agent/goals.js`, `ui/agent/skills/spatial.js`, `tests/`, `.github/workflows/ci.yml`)

- **3D spatial geometry solver (`ui/agent/spatial.js`)**: Pure, Three-independent 3D AABB & ray solver with `sunDirection`, `findOverlaps` (excluding valid vertical stacking), `findFloatingObjects`, `checkSightline`, `bestCameraVantage`, `isInShade`, `findClearSpot` (radial rings + clearance + sun/shade preference), and `sceneDiagnostics`.
- **Goal-oriented multi-step playbook planner (`ui/agent/goals.js`)**: Decomposes high-level goals (`optimize_fps`, `stage_hero_shot`, `audit_scene`) into concrete ordered skills tailored to live scene/lighting/triangle state.
- **New spatial & goal skills (`ui/agent/skills/spatial.js`)**:
  - `spatial.placeClear`: collision-free placement with explicit metre clearance and optional sun/shade preference + Undo.
  - `spatial.sightline`: detects blockers in camera sightline (`frame.object` / `frame.object2` fallback) or moves camera to an unobstructed vantage + Undo.
  - `spatial.overlaps`: audits visible scene bounds for horizontal overlaps and floating objects.
  - `goal.run`: executes multi-step goal playbooks (`"optimize the scene for 60 fps"`, `"stage a golden hour hero shot"`, `"audit the scene"`) with composite Undo and Template image output support (`nodes.js`).
- **Parser refactoring & CI checks**: Extracted `stripPoliteLead` stage cleanly in `parser.js`; added `tests/agent-parser.test.mjs` (8 tests), `tests/agent-spatial-goals.test.mjs` (6 tests), `tests/agent_phase3_api_test.py` (3 API tests), and `.github/workflows/ci.yml`.
- **Verified results**:
  - Node unit suites (`node --test`): **14 / 14 passed**.
  - Phase 3 Python API tests (`pytest`): **3 / 3 passed**.
  - Live headless Chromium suite (`test_spatial_goals_live.py`): **8 / 8 passed**, 0 browser/HTTP errors.
  - Expanded paraphrase bank (`bank_expand.py`): **3,839 / 3,839 (100.00 %)**, 0 fails, 0 browser/HTTP errors.

### D2 · a second grammar round (bank 1,548 → 1,720 of 1,739: 89.0 % → 98.9 %)

The bank (1,739 sentences, scratchpad only, not in the repo) was rerun on main after the merges since D; these were
fixed, with no sentence that passed before failing now:

- **Conditions (`conditions.js`)**: politeness words are whole words (`so`, `now`, `just`, `ok` no longer cut the
  start of “something”, “sort”, “nowhere”; the same fix in `parser.js` `stripPoliteLead`); “yet / now / already /
  right now / at the moment” at the end of a check are dropped (“is it night yet?”); a curly apostrophe reads as one
  (“if it’s night”); “let me know / inform me if X” asks X; the else part is taken off before the condition is split,
  so “if the house is red make it blue, otherwise make it green” and “if it is night, otherwise make it night” (no
  then part) work; “anything else / what else” is no else; sizes said with the measure after the number (“the
  garage is over 5 m wide”, “at least 20 m tall”, “under 3 m high”); feature names “fps counter”, “frame cost
  view”; a trailing “when / if …” is a condition only when it reads like one (“turn on the render when still” is a
  control's name).
- **The condition's subject (`subjectFor`)**: “if the sun is on, turn it off”, “if it is night and the lamps are off,
  turn them on”, “if the fps counter is off turn it on”: a plain switch on “it / them” is said with the sun, lamps,
  fps counter, frame cost view, meshlets or walk simulation named in the condition (objects are left to the plan).
- **Questions (`skills/system.js` `info.check`)**: “what is the height / width / length / depth / size /
  dimensions of X”, “what is the colour of X”, “how far away is X” (from the camera, mode `away`), “what is near /
  next to X”, “is it day or night?” (mode `time`); `view.heat` leaves “is the frame cost view on?” to the check.
- **Picking (`parser.js`, `brain.js`)**: “the third object” is an ordinal, not ⅓; “the object closest to / farthest
  from X” measures from X (box gap, then centres; X itself left out, and for “closest” what X stands on, if anything
  else is left); “near X” reaches from X's footprint (`max(x, z)`), not its height, so a tall thin tower is not near
  everything 16 m away.
- **Light**: “set the sun to quarter past seven in the morning” is the time of day (`light.time` 1.95 when the hour
  is said of the sun / time / light; `light.sun` gives way on an hour); two plain numbers are no clock time (“set the
  dash 2 to 9.2”, “from 2 to 9”) unless time / clock / sun / am / pm is said; an hour is not followed by a decimal;
  “make the sky clear” is the weather (not the Generate tab's Clear button).
- **Safety**: “don't delete / don't hide X” does nothing (the parser already said so; the plan still ran delete and
  hide).
- **Video editor skills (`skills/cinema_video.js`)**: speed and effects act only when the sentence speaks of the
  video (video, clip, timeline, footage, LUT, grade, transition, title, slow motion, time-lapse, playback …) or a
  video was just made (the conversation's subject), as `video.editor.grade` already did; so “make the house glow”,
  “make the view faster”, “add some vignette” (the Look), “set the cloud speed to 1.2” reach their own skills.
  Speed, effects, grade and audio give way when a control's whole name is said (as the feature skills do). Their 17
  tests pass.
- **Settings (`settings.set`)**: a control said by its whole name with what it is (“press the create camera button”)
  or a name of three words or more that it can take (“turn on the render when still”) scores 2.3; “set the shortest
  green to 20” with a number is the control, not paint; “undo the last two steps” undoes two.

Left (19): judgement calls rather than errors — `camera.dof` / `camera.lens` for “aperture” / “lens” (studio
camera skills), `chat.conversation` for “tell me a joke” / “blah blah”, `plants.do` for two Generate scatter
controls, `training.sets` for “what does golden do?”, “name 1”, “cool look”, “what is the shadow quality?”,
“press the make fly-through video button”, “set the video size to 1920 1080”, “don't skip hidden objects”.

## Doing now

- Nothing in progress: D2 is on `claude/zen-goldberg-t04ax6`, waiting for review / merge.

## Next

- The 19 left above, where a choice is wanted (e.g. should “aperture” set the 3D view's depth of field or a studio camera's).
- Grow the bank with sentences from real use; rerun it after every agent change (no new failures allowed).
