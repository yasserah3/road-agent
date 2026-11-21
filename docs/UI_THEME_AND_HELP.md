# The look and the help

Five files, loaded last on the page (`ui/index.html`): `theme.css`, `help.js`, `sections.js`,
`motion.js` and `polish.js`. They change how the app looks and add help. They change no feature,
element id, handler or setting. The design system they follow is recorded in `DESIGN.md` at the
repository root.

## `ui/theme.css`: the look

The design direction comes from the ui-ux-pro-max skill. The base is "Dark Mode (OLED)" on deep
slate, with a calm indigo primary and a cyan accent. Motion is 150–300 ms with ease-out curves,
focus is always visible, and reduced motion is respected.

- **Palette.** The app's own colour variables (`--app`, `--panel`, `--line`, `--blue`, …) are
  redefined, so every panel, module and pop-up follows. The background is slate `#0B1120` with
  soft indigo and cyan glows. The primary colour is indigo `#6366F1` and the accent is cyan
  `#22D3EE`; the main gradient runs from indigo to cyan.
- **Panels.** Rounded (12 px) glass cards with a soft shadow. Each title has a small gradient
  mark.
- **Buttons: three tiers.**
  - **Main action:** one per tab carries the gradient (Generate texture, Export web scene, Train on
    pairs, Generate surface, Recalculate). It is deep enough for white text (5:1 or more). On
    hover it lifts 1 px, glows and shifts the gradient; on press it shrinks to 98 %.
    - Not ready yet, it shows a dashed indigo outline. Export web scene shows it too while it
      could be pressed but there is nothing to export (no scene shown, or no project name),
      and its tooltip says which.
    - Generate texture and Export web scene sit in a footer pinned to the foot of their column,
      in view the whole time the tab is open (the real buttons, moved there: same ids and
      handlers). The column's content ends above the footer.
    - Export web scene spans its row.
  - **Action:** every other ordinary button is indigo-tinted glass.
  - **Secondary:** dark glass, with a soft tint on hover.
  - **Selected:** pressed toggles, segments, sky cards, layers and rows share one look: an indigo
    tint with a full outline.
  - **Disabled:** calm but readable, with a dashed outline.
  - **Red and green:** red only takes something away, and green confirms. "Apply and generate
    again" is an ordinary action.
- **Rows of buttons** become even tiles that wrap (`auto-fit`, at least 118 px each) instead of
  squeezing.
- **Tabs.** The selected tab has an indigo underline that grows from the middle. Arrow keys, Home
  and End move between tabs. The build tag shows when you point at the app's name. When you switch
  tabs, the new page rises gently into place (staggered by 40 ms).
- **Fields.** Rounded, with an indigo focus ring.
- **Notes.** The app's status notes show two quiet lines; the full text appears on hover or
  focus. Warnings and errors always show in full.
- **Export choices.** The export lists show short choices (e.g. "KTX2 · high quality (UASTC)");
  the full wording is in each list's tooltip. Values are unchanged.
- **Readable.**
  - Text is at 4.5:1 or more, and nothing is under 11 px.
  - Sliders, "!" badges and group headings are at least 24 px high.
  - Checkboxes are 16 px, and their label takes the click too.
  - Fields with a list put the label above, so choices aren't cut off.
- **Empty states.** The empty 3D view says what to do first. No stray box shows in the Train or
  Generate viewer before a picture is drawn.
- **Dialogs.** They open with a short scale-and-fade over a blurred backdrop.

## `ui/help.js`: tooltips and "!"

- **Tooltips.** Hovering a control that has a description (its `title`, or an entry in
  `ui/help/catalog.json`) shows the first sentence of it in a small tooltip after about 0.4 s.
  Keyboard focus shows it too. The browser's own tooltip is held back while ours shows, and the
  control's title is given back when it hides, so code that reads or sets titles is unaffected.
  - In a side column the tooltip opens beside the column, over the viewer, so it hides no
    neighbouring control.
  - A control you just clicked shows no tooltip until the pointer leaves it.
  - The first line is a whole sentence; a long one ends at a clause, never mid-phrase.
  - The tooltip's own "!" takes keyboard focus only while the tooltip shows.
- **Why it's off.** A disabled button's tooltip starts, in amber, with why it is off, e.g.
  Generate texture: "Load a street mask." The reason comes from its panel's status line.
- **"!" in a tooltip.** It opens a pop-up with the full description and, for the main features,
  a picture of what it does. The pictures are in `ui/help/`. Esc, the × or a click outside
  closes it, and focus returns to the control. F1 opens it for the control under the pointer.
- **Panel "!".** A panel's long explanatory notes are folded into one "!" beside its title. The
  pop-up shows the notes for what is on screen now.
  - Only plain text folds: a note with an id, data attributes, a role or a live region, or with a
    control or link in it, stays where it is. Text inside a label (a "required" mark, a unit)
    never folds.
  - If the app later writes into a folded note (a status), the note comes back by itself.
  - In the pop-up each note leads with what it is about, in bold: the field, subheading or
    button just before it (e.g. "Surface grain · 0 clean, 50 as learned, 100 dirty"); a note
    inside the road marking guide or the island materials box is about that box.
- **The catalog** (`ui/help/catalog.json`) gives a description to controls that had none: `{text,
  img, caption}`.
  - Entries are keyed by element id, the top tabs by `tab:<name>`, and controls without an id by
    `sel:<CSS selector>` (e.g. `sel:[data-mode="alpha"]`).
  - Every visible control of the Generate, 3D and Train tabs has a description.

## `ui/sections.js`: grouped, foldable panels

- **Folding.** Every side panel folds open and closed from its title. Click it, or use Enter or
  Space. It slides smoothly and a chevron turns. Each panel remembers how you left it.
  - Rarely needed panels start folded the first time: Large road areas, Project Area, Layout,
    Decals, Bridges, HTML scene objects, Priming results, Junctions, Photo render, Baked light,
    Look, Ground plane, Linked HTML, Layout surfaces, and Traffic.
  - Nothing inside a folded panel takes keyboard focus once it has slid shut.
  - A folded panel opens by itself when the app shows something new inside it.
- **Groups.** Panels stand in named groups in workflow order:

  | Tab | Groups |
  |---|---|
  | Generate | **Map** (Imported 3D scene, Input, Large road areas, Project Area, Layout) → **Objects & plants** → **Roads & generate** (Settings, Decals, Bridges) → **Review** |
  | 3D | **Scene** → **Light & sky** → **View & render** |
  | Train | **Teach**; **Check** → **Results** |

  - A group's heading folds or opens all its panels and shows how many are open.
  - Panels are ordered with CSS `order` and placed in that order in the page too, each group
    heading just before its first panel, so the keyboard goes down a column as it is seen. Ids,
    handlers and contents stay the same; only their place among their siblings changes.
- **Subsections.** Inside the long panels, each subheading folds what follows it. Click it, or use
  Enter or Space.
  - Settings (Generate) has Lanes, Markings area, Materials and 3D model. The first time, all but
    Materials start folded.
  - The Road markings box starts folded too.
  - The Export panel has Desktop version and Mobile version (open) and More (the UI and Editor
    toolkits, folded).
  - The panel's actions and status lines stay in view whatever is folded: Detect junctions,
    Update 2D texture, Generate texture, Download 3D model, the export buttons and their notes.
  - A folded subsection opens when the app shows something new in it.
  - It is remembered in `rta.sub.v1`. Every subheading reads at one size.
- **Long lists.** The Objects and Plants lists get a heading with their count ("Plants · 8").
  Once a list is longer than three, it starts folded the first time: folded, it shows only the
  selected row (objects mark theirs). Remembered in `rta.lists.v1`.

## `ui/motion.js`: work in progress

It reads what the app already shows and changes nothing:

- **Job lines in the console.** A job such as "Training: stage · 42% · …" gets an animated
  gradient bar filled to its percentage, or a moving shimmer while the share is not known. When
  the job ends, the line flashes green (done) or red (stopped).
- **The page is working.** A thin gradient strip runs under the top bar and a pulsing dot shows in
  the status bar while anything runs: a job, or a status ending in "…".
- **Busy buttons.** The button that started the work shows a spinner until it is enabled again or
  its job ends, then flashes once. It spins only while something says it is working, so a button
  that is disabled for another reason never spins.
- **Viewers.** The viewer being filled (the Generate, Train or 3D view) shows a soft shimmer
  meanwhile.

## `ui/polish.js`: finishing touches

- **The empty 3D view.** It shows "No scene yet · Open a saved scene, or Generate 3D scene from
  your last texture." while nothing is loaded and nothing is being built.
- **Names.** It gives a name to a control the page left without one (the sidewalk width maximum).
- **Tab keys.** Arrow keys, Home and End move between the tabs.
- **The Export panel.** The web export's existing elements (Project name to the mobile result)
  are moved, unchanged, into a panel of their own, the last of the 3D column, in its own
  "Export" group. The UI and Editor toolkits go under a folded "More" at its end.
- **Not ready.** Export web scene and Export for mobile show the waiting look while no scene is
  shown or the project has no name; they can still be pressed, and the app answers as before.
- **Footers.** Generate texture and Export web scene are moved into a footer pinned to the foot
  of their column (`.rta-dock`), the column's last child.
- **Opening a scene.** From pressing Open selected scene until the scene is shown, the page
  shows its work: the strip, the viewer shimmer, a busy Open button, "Opening the scene…" in the
  status bar, and "Opening the scene…" / "Scene shown." for screen readers.
- **The 3D bottom card.** On the 3D tab it shows the scene's own summary: the scene, its objects
  and plants, baked light, and whether Export is ready. The 2D texture card stays on Generate.
- **The 3D hint.** The status bar's hint reads "Drag: orbit | Right-drag: pan | Wheel: zoom" on
  the 3D tab.
- **Saved scenes.** Scenes with the same name show a short id after it in the list ("Imported
  scene · 02dd6b"); the values stay the scene ids.
- **Names.** The scale field of each object and plant row is named "Scale of <name>".
