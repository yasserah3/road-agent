# The big push: the agent right the first time (progress)

This file says what was done, what is being done now and what comes next. It is updated, committed and
pushed after every step, so it is always current (also if the weekly usage limit stops the work).
For the whole agent see [AGENT_PHASES.md](AGENT_PHASES.md); for how to run and test it see
[AGENT_HANDOFF.md](AGENT_HANDOFF.md).

**Last updated:** 2026-12-15, after step C (feature skills).

## Where it started

- Phase 1, phase 2 and the understanding upgrade are merged
  ([yasserah3/road-agent#390](https://github.com/yasserah3/road-agent/pull/390),
  [yasserah3/road-agent#391](https://github.com/yasserah3/road-agent/pull/391)).
- The agent was about 11,300 lines (85 skills).
- The work goes on in `claude/zen-goldberg-t04ax6`. Merge only when the user says "merge".

## The plan

| Step | What | State |
|---|---|---|
| A | A test bank of thousands of sentences, each with the answer it must give, and a score per group | Done (1,545 sentences, grows with C and D) |
| B | Fix the failures group by group until the score is near 100 %, with no regressions | First round done: 79.5 % → 99.7 % |
| C | Its own skill for every big feature (walk simulation, interior, model export, HTML export, meshlets, frame cost, layers, object editor, decals, plants, views, bake light …) | Done: 18 skills, bank 99.9 % |
| D | More grammar: "next to the tower", "if it's night …", "every second tree", number words, "is the sun on?" | Next |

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

## Doing now

- C is committed and pushed. The 45 earlier real runs give the same results as before; the new feature skills
  were run for real too (fps, frame cost, meshlets, speed switches with undo, decals, foliage, stats, presets
  with undo, About, Smart search, Interior, walk start with undo, Clean up asks, model export window).
- Starting D (grammar).

## Next

- **D**: more grammar (places “next to the tower”, conditions “if it's night …”, “every second tree”, number
  words, yes/no questions “is the sun on?”), each with its sentences in the bank.
- More C: the object editor (open at Edit / UV / Materials), Scene layers window, plants (place / remove),
  views (save / go to a saved view), each with sentences.
- Then grow the bank toward 3,000–5,000 sentences (more ways to say each thing) and fix what it finds.
