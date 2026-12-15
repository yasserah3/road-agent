# The Agent tab: phase 1 report and the plan for phases 2 and 3

The Agent is a helper that runs on your own computer, with no internet and no AI service. It is made
only for Road Texture Agent: you write in plain English, it works out what you mean, does it with the
program's own controls and functions, and says what changed.

The work comes in three phases. Each phase is tested, pushed and merged only after your OK.

| Phase | What | State |
|---|---|---|
| 1 | The Agent tab, its brain and its skills | **Done**: merged into main ([yasserah3/road-agent#390](https://github.com/yasserah3/road-agent/pull/390)) |
| 2 | Daily training from the Google Drive dataset | Not started. Waits for your OK |
| 3 | Skills that use the dataset | Not started. Comes after phase 2 |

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
- **Nothing learned from the dataset yet.** That is phase 2.

---

## Phase 2: daily training from the Google Drive dataset (planned)

**Goal:** every day, the agent signs in to your Google Drive, finds the new sets in the
**Texture Agent** folder, downloads them, learns from them, and writes a log of what it learned.

### 1. Google sign-in

- **Your part, once**: create an **OAuth client** of type *Desktop app* in Google Cloud Console and
  turn on the **Google Drive API**. Then paste the client ID into the Agent's settings. I will write
  the exact steps.
- **Sign-in**: you sign in from the Agent tab. The browser comes back to the program on this computer.
- **Access**: read-only, scope `drive.readonly`. The agent can never change or delete anything in your
  Drive.
- **Where the key stays**: the sign-in key is kept only on your computer, in
  `<workspace>/agent/drive/`.

### 2. Daily sync

- It walks the dataset folders: Architecture, Materials, Light and 3D Models, and their 45 category
  folders.
- It downloads only the sets it does not have yet, for example `Concrete_Day12_Set02/`.
- It checks each file's checksum, picks up where it stopped after an interruption, and reads
  `DAILY_PROGRESS_REPORT.md`.
- Files go to `<workspace>/agent/dataset/<Domain>/<Category>/<Set>/`.

### 3. Schedule

- You choose the time and the days.
- It runs while the server is running. A day that was missed runs at the next start.
- **Train now** starts it at once, and **Stop** stops it.

### 4. What training means here

There is no neural network. Every number is worked out directly from the files, so the same set always
gives the same result.

**From the text:** every word of `00_Prompt.txt` and of each channel's `.txt` is learned, which gives
two kinds of knowledge.
- **English**: new words go into the spelling corrector, together with the phrases and the words that
  often appear together.
- **Word ↔ effect**: for each word, the agent compares the pictures of sets whose prompt has the word
  with those whose prompt does not. That links "golden hour" to warm light and low sun, "glossy" to
  low roughness, and "weathered" to more contrast and grain.

**From the images**, with the three methods the Generate tab already uses (`road_texture/app/analysis.py`):
- **Neighbour pixels**: tone, local contrast, grain size and direction.
- **Far pixel pairs**: repetition, such as tile and brick size.
- **Random rectangles**: a library of patches.

Plus measurements for each kind of set:
- **Materials**:
  - colour in linear light
  - roughness, metallic, height and AO values
  - the DirectX normal convention (G is flipped for OpenGL)
- **Architecture**: Beauty compared with Albedo gives the lighting ratio, and the Depth, AO and Normal
  passes are measured (camera space, near = 255).
- **Light study**: for each of the 5 states (morning 5200K, noon, golden hour 3400K, night warm 2700K,
  night multicolour), the colour temperature, brightness, contrast and shadow ratio. These become light
  presets.
- **3D Models**: the six views are cut out of each sheet (front, back, 3/4, left, right, top, at the
  given pixel boxes). Then the outline and proportions of each view are measured.

**Where results go:** each set's results go in `<workspace>/agent/training/sets/<set>.json`. What it
has learned so far, per category, goes in `knowledge.json`, kept per day.

### 5. Log and progress

- A new **Training** view in the Agent tab shows the progress, the schedule, sign-in and each day's
  log.
- Each day's log has the sets found, downloaded and analysed, the time taken, any errors, and what was
  gained: new words, new categories, and values that changed.
- The Brain view shows the totals.
- You can ask the agent "what did you learn today?".

### 6. Testing

- **Here**: the sync and training are tested against a stand-in for Google Drive (a local folder in the
  same shape), so the real Google sign-in cannot be tested in the cloud environment.
- **Your part**: the real sign-in is tested by you on your computer, the first time you use it.

### What I will need from you for phase 2

1. The OAuth client ID (Desktop app type). I will guide you through creating it.
2. The time of day you want the training to run.
3. Your OK to start.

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
