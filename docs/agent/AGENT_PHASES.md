# The Agent tab: phases 1 and 2, the understanding upgrade, and the plan for phase 3

The Agent is a helper that runs on your own computer, with no internet and no AI service. It is made
only for Road Texture Agent: you write in plain English, it works out what you mean, does it with the
program's own controls and functions, and says what changed.

The work comes in three phases. Each phase is tested, pushed and merged only after your OK.

| Phase | What | State |
|---|---|---|
| 1 | The Agent tab, its brain and its skills | **Done**: merged into main ([yasserah3/road-agent#390](https://github.com/yasserah3/road-agent/pull/390)) |
| 2 | Daily training from the Google Drive dataset | **Done**: merged into main ([yasserah3/road-agent#391](https://github.com/yasserah3/road-agent/pull/391)) |
| 2b | Deeper understanding and brain (your request after phase 2) | **Done**: merged into main ([yasserah3/road-agent#391](https://github.com/yasserah3/road-agent/pull/391)) |
| 3 | Skills that use the dataset | **Built & verified**: `dataset.material`, `dataset.relight`, `dataset.enhance`, `dataset.model`, `dataset.export`, `dataset.compare` (`feat/agent-phase-3-dataset-skills`) |

---

## Phase 1: what was built

### The three parts of the agent

Every agent has three parts: **Understanding**, **Brain** and **Processing**. All three are written by
hand for this program. Nothing is guessed by a model.

**Understanding** reads your sentence.
- It splits the sentence into words, finds the base form of each word ("moved" → move), and corrects
  spelling mistakes against the words it knows.
- It reads numbers with units ("1.5 m", "20%", "45 degrees", "3400K") and directions ("left", "up",
  "toward the camera").
- It splits a request into steps at "then" and ";". It joins lists with "and", for example "the house
  and the garage".
- It knows pronouns ("it", "them": what we just talked about), counts ("two"), superlatives ("the
  biggest") and ordinals ("the third").
- Files: `road_texture/ui/agent/lexicon.js`, `language.js`, `english.js`, `vocab.js`, `parser.js`.

**Brain** decides what to do.
- **Knowledge** (`knowledge.js`): when the tab opens, it reads the whole program: 534 controls (each
  with its label, help text, panel and tab), 79 console commands, every chapter of the user manual,
  the code index (the functions, window APIs and routes of every file, with the comment above each),
  the projects, and the objects of the open scene.
- **Memory** (`brain.js`): what each chat said, stored values ("let width = 3"), named groups, what
  we are talking about, the last skill used. A child chat also reads the chats above it.
- **Choosing**: every skill scores how well it fits the sentence, and the best one runs. When a name
  fits several objects, it asks which one.

**Processing** does the work.
- The chosen skills run one after another, through the program's own functions only.
- Each one reports what changed, as a table (from → to).
- Each change gets an **Undo** button and one step on Ctrl+Z.

### The skills (64, in 14 groups)

This is the list at the end of phase 1. Phase 2 added 8 training skills, and the understanding upgrade
added 13 more (see below): 85 in all.

| Group | Skills |
|---|---|
| Objects (21) | Select, Clear the selection, Frame, Hide, Show, Isolate, Delete, Restore deleted, Move, Place next to / on another, Rotate, Scale, Duplicate, Mirror, Rename, Replace, Put in a group, Line up / arrange, Drop to the ground, Cast shadow on / off, Open the object editor |
| Light & sky | Time of day, Sun light, Weather and haze |
| Camera & view | View from a side, Zoom, Orbit, Orthographic / perspective, Walk simulation, Open a tab |
| Render | Render with passes, Download a render |
| Color & image | Enhance a render (photoreal, cinematic, warm, cool, golden, moody, airy, dramatic, foggy, night, black and white, vintage, soft, crisp) |
| Materials | Paint, Change the finish (glossy, matte, metal …), Make glow, What is it made of |
| Settings | Change a setting, Run a console command, Run a shortcut action, Show where a setting is |
| Projects | List projects, Open a project |
| Analysis | Analyze speed, Analyze the program, Look at a render |
| Knowledge | What I can do, How do I …, Explain a feature, Where is …, Count objects, Describe the scene, What is selected, Current state |
| Variables | Store a value, Calculate, Show stored values, Name a group of objects, Remember a fact |
| Chat | Hello, Do it again, Say, Undo, Not understood |

Examples that work:
- "select the house and the garage then make them blue"
- "make the two biggest buildings 20% smaller"
- "golden hour", "set exposure to 1.2", "set shadow quality to ultra"
- "turn off skip objects hidden behind walls"
- "render the view with passes", then "make it cinematic"
- "where is the fog setting?", "what does simplify far detail do?", "how do I export to html?"
- "why is it slow?", "let width = 3", "what is width * 2?"

### Renders and their passes

A render keeps 9 passes:
- **Beauty**: the view as drawn, with no selection outline.
- **Albedo**: surface colour only.
- **Normal**: in camera space.
- **Depth**: near is white.
- **AO**: ambient occlusion.
- **Lighting**: the light each pixel gets.
- **Clay**: every surface grey under the scene's lights.
- **IDs** and **Mask**: one colour per object.

Click the picture to open the viewer. You can see each pass, compare two passes with a slider line, and
download them. They are saved under `<workspace>/agent/renders/`.

Files: `passes.js`, `image-ops.js`, `skills/render.js`.

### The tab itself

- **Project tabs** at the top: each tab can be linked to a project.
- **Chats as a tree**: **New chat** starts empty. A **child chat** (↳) knows everything in the chats
  above it.
- **Chat and Template**: every chat has a Chat tab and a Template tab.
  - The **Template** is a node editor. Nodes are grouped on the left: Prompts, Objects, Light, Camera,
    Render, Color, Materials, Settings, Analysis, Variables, Logic & math and Output.
  - Wires are typed.
  - **Run** runs the graph, and the output nodes (Result, Render view, Value, Say) show what changed
    and the pictures.
  - **+ Starter** builds an example graph, and **Open as nodes** turns an answer into nodes.
- **Skills** view: every skill with its summary, its words and its code.
- **Brain** view: what the agent knows. **Read it** shows how it reads a sentence, without running it.
- **The paint blob**: a character on the chat bar, drawn with the rules of hand-drawn cartoons (squash
  and stretch, anticipation, follow-through, arcs). It breathes, blinks and looks at the mouse. It runs
  along the bar while the agent works, and it reacts when clicked. You can drag it and throw it.
- On a phone-width screen, the chat list opens from a ☰ button.

Files: `ui.js`, `nodes.js`, `blob.js`, `agent.css`, `agent.js`.

### The server side

`road_texture/app/agent.py` keeps everything under `<workspace>/agent/`:
- `state.json`: the project tabs.
- `chats/<id>.json`: one file per chat, holding its messages, template and memory.
- `renders/<id>/`: one folder per render.

It also builds the code index, from every program file git tracks.

### Changes outside the Agent tab

- **Tab button and links**: the Agent tab button and pane in `index.html` and `app.js`, plus one line
  each in `shortcuts.js` and `console-activity.js`.
- **3D editor save fix**: two quick edits (for example rotate, then hide right away) could make the
  server refuse the second save with "This scene changed". A layer save now waits until a visibility
  save still on its way has finished. This was already possible with fast clicking, not only from the
  agent.
- **Docs**: a user manual chapter (**Agent**) and an Agent entry in `CLAUDE.md`.

### How it was tested

Everything was tested in a headless browser against a test scene:
- the chat requests above
- delete and undo, and the Ctrl+Z order
- render passes and the viewer
- the Template Run
- child chats
- the Skills and Brain views
- the phone layout
- quick edit sequences: rotate, hide, show, scale and undo, with no save errors

### What phase 1 cannot do yet

- **English only, this program only.** It understands what its words and the program's labels
  cover; it does not hold a general conversation.
- **Materials are not saved by themselves.** A painted or changed material shows at once. To keep it
  with the scene, save it from the Object editor's Materials.
- **Nothing learned from the dataset yet.** That is phase 2 (below).

---

## Phase 2: daily training from the dataset (built)

**What it does:** at the time you choose, the agent reads the **Texture Agent** dataset (from your
Google Drive or from a folder on this computer), fetches only the new and changed sets, learns from them,
and writes a log of the day: what it found, fetched and learned, and what it gained.

### 1. Where the dataset comes from

The Training view (Agent tab › **Training**) has two choices:

- **Google Drive**, with your own Google sign-in.
  - **Your part, once** (about 5 minutes), in [Google Cloud Console](https://console.cloud.google.com/):
    1. Make a project (any name).
    2. **APIs & Services › Library**: turn on **Google Drive API**.
    3. **Google Auth Platform** (the OAuth consent screen): any app name, your e-mail, audience
       **External**. Add yourself as a test user, or press **Publish app**. In testing, Google ends the
       sign-in after 7 days; published, it lasts.
    4. **Clients › Create client**, type **Desktop app**, then **Download JSON**.
    5. In the Training view, choose that JSON file, then press **Sign in with Google**.
  - Google opens in a new window. If it says "Google hasn't verified this app", choose
    **Advanced › Go to …**: the app is your own.
  - **Read only**: the scope is `drive.readonly`. The agent can never change or delete anything in your
    Drive.
  - The key and the sign-in stay on this computer, in `<workspace>/agent/training/drive/`. **Sign out**
    also tells Google to end the sign-in.
  - The Drive folder can be changed (a link or an id). The default is the "Texture Agent" folder.
- **A folder here**: for example the folder that **Google Drive for desktop** keeps in step with your
  Drive. Then no sign-in is needed.

### 2. A training run

1. **Look**: it walks the dataset. Any folder that holds pictures or texts is a set. Its first folder is
   the part (Architecture, Materials …) and the folder above it is the category.
2. **Fetch**: only files that are new or changed (Drive's checksum, or size and date for a folder).
   - 4 files at a time, each written to a `.part` file first, so a stopped run never leaves half a file.
   - It stops when less than 1.5 GB is free on the disk.
   - The files go to `<workspace>/agent/dataset/<Part>/<Category>/<Set>/`.
3. **Learn**: each set that is new or changed (see 4).
4. **Join**: everything learned goes into `knowledge.json` (a copy is kept per day in `history/`).
5. **Log**: the day's log, `days/<date>.json` and `days/<date>.md`.

Buttons: **Train now**, **Only fetch**, **Learn again** (from the sets already here) and **Stop**. A
stopped run keeps what it already fetched and learned; the next run goes on from there.

### 3. The schedule

- Tick **Train by itself**, choose the time and the days.
- It runs while the program is open. A day that was missed (the program was closed) runs at the next
  start.
- Turning it on, or changing it, never starts a run at once: it waits for the next chosen time.
- You can also ask the agent: "train every day at 3 am", "train on weekdays at 22:30", "turn off the
  daily training". This can be undone.

### 4. What training means here

There is no neural network. Every number is measured from the files, so the same set always gives the
same result. The code is `road_texture/app/agent_learn.py`.

**From the text** (`00_Prompt.txt` and the `.txt` beside each picture):
- The words of the values are learned, not the labels: in "Scene: a cozy living room" it learns "cozy",
  "living", "room", but not "Scene". Names such as "Day01" or "Set02" are left out. Colour temperatures
  such as "2700K" are kept.
- **English**: the words and the pairs of words that come together ("golden hour", "rough weathered").
  They join the agent's vocabulary, so it reads your spelling better.
- **Word ↔ effect**: for each word in at least 3 sets, the agent compares the sets that have the word
  with those that do not, measure by measure (Cohen's d). For example "golden" → lower colour temperature
  and more saturation in Architecture; "glossy" → lower roughness in Materials.

**From the pictures** (each picture is read at most 512 px wide):
- **Colour and light** (beauty, albedo, previews, lighting, light studies): brightness in linear light,
  contrast, saturation, colourfulness, warmth, colour temperature (only for white-ish light), the share in
  shadow and in bright light, and a 5-colour palette.
- **Surface** (colour and height maps), with the Generate tab's methods (`app/analysis.py`):
  - neighbour pixels: grain, grain size, fine contrast, streak direction;
  - far pixel pairs: repeat size and how strongly it repeats;
  - random rectangles: a patch library per colour map (`training/patches/`).
- **Grey maps** (roughness, metallic, height, AO, specular, depth): average, variation, darkest and
  brightest values.
- **Normal maps**: bumpiness and flat share, in the DirectX convention of the dataset.
- **Emission**: the glowing share and its brightness.
- **Architecture**: Beauty ÷ Albedo gives how lit the surfaces are.
- **Light study**: each of its 5 states is measured on its own and becomes a light preset (colour,
  colour temperature, brightness, contrast, warmth).
- **3D Models**: the six views are cut out of each sheet; the outline of each view gives width ÷ height
  and depth ÷ height of the object.

### 5. The Training view and the log

- **Left**: where the dataset is (and the Google sign-in), the daily training, what to learn (the parts
  of the dataset, full size or small 512 px copies), and the disk space it takes.
- **Right**: the run buttons and the progress, the totals, then three parts:
  - **Days**: each day's runs: sets found, new and changed, files and MB, sets learned, the new words,
    new categories, what words do (new), values that moved, problems, and the dataset's own report
    (quoted when it changed). **Download the log (.md)**.
  - **What I learned**: per category its usual values (with the range), colours and words; the light
    studies; and a search for what a word does.
  - **Sets**: every set with its picture; click one for its prompt and all its pictures with their
    measures.
- The **Brain** view shows the totals too.

### 6. New skills (8, in a new group "Training")

| Skill | Example |
|---|---|
| What I learned | "what did you learn today?", "what did you learn this week?" |
| Training status | "training status", "when is the next training?", "is the training running?" |
| Train now | "train now", "start the training", "only fetch the new sets" |
| Stop training | "stop the training" |
| Daily training | "train every day at 3 am", "turn off the daily training" |
| What the dataset taught | "what does golden do?", "what do you know about concrete?", "how does golden hour look?" |
| Find sets | "show me golden hour sets" |
| Open Training | "open training", "sign in to google drive" |

### 7. How it was tested

- **The learning**: a made-up dataset in the same layout (3 days, 57 sets: Architecture, Materials,
  light studies and model sheets), 57 sets in about 7 s, no errors. The words and effects came out as
  expected (golden → warm, glossy → low roughness, weathered → high roughness), the light presets
  (golden hour ≈ 2900 K) and the model proportions too.
- **A folder as the source**: days 1–2 first (38 sets), a second run with nothing new (0 fetched), then
  day 3 added (only the 19 new sets fetched and learned), a changed file (only that set again), "keep
  small" (pictures 512 px, no fetch again after), Stop in the middle (what was learned is kept), and the
  schedule (no run on the day it was turned on, a missed day runs at the next start).
- **Google Drive**: against a stand-in for Google written for the test: the whole sign-in in the
  browser (the window closes itself after), PKCE, the token and its refresh when it expired, paging,
  a shortcut to a folder, a Google Doc read as text, sign-out (Google is told), and the error messages.
- **The Training view and the chat**: in a headless browser, wide and phone width.
- **Phase 1** still works: the phase 1 request list again, with no errors.
- **The real Google sign-in** can only be tried by you, on your computer, the first time.

### What phase 2 cannot do yet

- The training runs only while the program is open.
- The agent knows what the dataset says and measures, but does not yet *use* it on the scene (making a
  material, relighting). That is phase 3.

---

## Deeper understanding and brain (built after phase 2)

You showed seven requests the agent got wrong. All seven now work the first time, and many more ways
of saying things were added around them.

### The seven requests you showed

| You said | Before | Now |
|---|---|---|
| "take a screenshot of the 3d viewport and make the look look better using airy look with strength 1.5" | rendered, then did not understand the rest | renders, then grades it **airy** at strength **1.5** |
| "do the same thing but change the look to airy" | explained a setting | does the last request again with the look **airy** |
| "enhance the look of the viewport and use airy look with strength 1.5" | used the look "Enhance" and set LUT strength to 2 | renders, then grades it airy at 1.5 |
| "make it golden" (after a render) | set the time of day | grades the render golden |
| "capture screenshot of the 3d viewport and make it golden" | set the time of day | renders, then grades it golden |
| "make the render golden" | set the time of day | grades the render golden |
| "change the enhance node look to golden" | set the time of day | changes the Template's Enhance node to golden |

### What changed in how it reads you

1. **Simple English first.** Before the rules read a sentence, it is put in the form they know:
   - "more big" → "bigger", "more stronger" → "stronger";
   - "enhance node change to airy" → "change the enhance node to airy";
   - "i don't like it, make it warmer" → "make it warmer";
   - "first select the house …" (order words before a verb are skipped);
   - "twice" after duplicate is a count of 2;
   - "turn it black and white" means make, not rotate.
   - Brain › **Read it** shows the rewritten sentence as "Read as".
2. **What each part is about** (`senses.js`). Each part of a request is first given a subject, in
   this order: the Template (node words), a picture (render, screenshot, capture), grade words, the
   live view's Look, the light, named objects, and last "it" = what we were just talking about. So
   "golden" after a render is the render's look, not the time of day, and "golden hour" alone is still
   the time of day.
3. **What we are talking about** is remembered: the last render, the last node, the last objects, the
   light or the view. While a request with several parts is planned, each part sees the parts before
   it: "select the tower, make it red, then frame it" works on the tower.
4. **Many commands in one message.** Each part becomes a step, in order. A part that only adds values
   joins the step before ("… using airy look with strength 1.5"). A step can bring the steps it needs
   ("render it at sunset" sets the time first, then renders).
5. **Again, with a change.** "do the same but with airy", "the same for the garage", "make it red
   instead", "do the same for the tower but green" repeat the last request with that one thing
   changed. "instead" first undoes the last request; "make it glossy instead" (after "make it blue")
   makes it glossy in place of the blue paint.
6. **Strength and amounts.** "airy 1.5", "golden at 0.8", "strength 1.5", "vintage at 50%",
   "50% stronger", "a bit stronger", "less strong": all are the grade's strength, never a setting.
7. **"The copies"** are what the last step made; **"the first one"** is the first of what we talk
   about.
8. **Leaving things out.** "hide everything but the tower", "paint everything except the house blue",
   "select all apart from the garage and the tower". Before, "hide everything but the tower" hid the
   tower: the opposite. If the left-out part matches nothing (a name that is not in the scene),
   nothing is done, so "delete everything except …" can never delete everything by mistake.

### New skills (13)

| Skill | Example |
|---|---|
| Live view look | "make the live view black and white", "give the viewport a cinematic look" |
| Street lamps | "turn the lights on" (by day it offers to switch to night), "dim the lamps to 50%" |
| Open a panel | "open the light panel", "close the weather panel"; "open the fog panel" opens Weather, the panel that holds the fog setting |
| Field of view | "set the field of view to 50", "make the view wider", "widen the view" (picks the nearest lens) |
| Undo the last request | used by "… instead" |
| Template: Change a node | "change the enhance node look to golden", "set its strength to 0.8", "set the look in the template to airy" |
| Template: Add a node | "add an enhance node", "add a prompt node that says make it warm" (wired in where it belongs) |
| Template: Remove a node | "remove the enhance node" |
| Template: Wire two nodes | "connect the render node to the enhance node" |
| Template: Run | "run the template", "run it" (after a Template change) |
| Template: What is in it | "what is in the template?" |
| Template: Open | "open the template" |
| Template: Last request as nodes | "turn it into nodes" |

### Better grading of a render

- A new look **replaces** the old grade (the picture is graded again from its source); the same look
  with "more" or "stronger" raises its strength.
- "remove the vignette" (or the grain, the glow, the haze …) grades it again without that step.
- "the shadows darker", "the highlights brighter" change only those tones.
- "the colours stronger" adds vibrance; "the colours weaker" takes saturation away.
- "add some vignette", "add grain" add only that effect.
- Each render remembers its grade (look, strength, changes, what was removed), so later requests
  build on it.

### Better settings

- "make the light warmer" → the Look panel's Warmth; "make it brighter" (with nothing rendered or
  named) → the Look panel's Brightness.
- A slider that goes below zero (Warmth, Tint …) is stepped, not multiplied, so "warmer" always
  makes it warmer.
- "contrast to 0.2" on a slider that shows whole numbers or % is read as 20.
- "turn on wet roads" turns a slider on to half way; "turn it off" sets it to none.
- "undo the last two steps", "go back", "take it back" undo.
- "what does X do?" explains, "is X on?" gives the state.

### How it was tested

- **211 sentences planned without running** (4 lists: single commands, everyday requests, several
  commands in one message, simple English). Every change was checked against the earlier results, so
  nothing that worked before broke.
- **The 45 earlier test requests** run for real: 42 gave the same answer as before, and the other 3
  differ only as intended (one more control found, the contrast fix, clearer grade wording).
- **Real runs in the browser** of your seven requests, a grading sequence (cinematic → without the
  vignette → 50 % stronger → darker shadows → stronger colours → black and white → weaker) and several
  commands with undo. All gave the right result, and every change could be undone.

### What it still cannot do

- It reads English only, and what its words and the program's labels cover. A sentence it cannot
  read gives "I did not understand" with the closest skills, never a wrong action without saying so.

---

## Phase 3: skills that use the dataset (planned)

New skills, and nodes for them, that use what phase 2 learned:

1. **Materials from the dataset**. For example: "make the wall concrete like the dataset", or "use a
   Terrazzo from day 12 on the floor".
   - It finds the set that fits your words.
   - It builds a real material from its maps: BaseColor, Normal (DirectX turned to OpenGL), Roughness,
     Height, AO, Metallic and Emission.
   - It puts the material on the objects through the Object editor, so it can be saved.
   - It can also make variations, for example "like this but rougher" or "a darker brick".
2. **Relight with the light study**. For example: "light it like the golden hour study", or "night
   with warm lamps". It sets the time of day, the sun and the lamps from the learned presets.
3. **Enhance renders with their passes**. It changes a render toward the look of the dataset's
   Architecture sets.
   - It uses Albedo, Lighting, AO and Depth to relight, add depth haze, set the AO strength and match
     the colour grade to the dataset.
   - It keeps all passes in the viewer.
4. **Rough 3D models from the six-view sheets**.
   - It cuts out the six views and takes the outlines, using the clay sheet to help.
   - It carves a solid from the views, turns it into a mesh, simplifies it and colours it from the
     object sheet.
   - It imports the model as an object of its category.
   - The result is rough and good for massing and placeholders, not a finished model.
5. **Export a render as a dataset set**. It saves a render's passes as `NN_<Channel>.png` + `.txt`
   with a `00_Prompt.txt`, the same layout as the dataset, so the program can make new sets.
6. **Compare with the dataset**. For example: "which category does this render look like?" or "how
   far is this concrete from the dataset's?".

Phase 3 is planned in detail after phase 2 is merged, because it depends on what the training learns.
