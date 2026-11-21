# The look and the help

Two files, loaded last on the page (`ui/index.html`). They change how the app looks and add
help. They change no feature, element id, handler or setting.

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
- **Buttons.**
  - Primary buttons carry the gradient. On hover they lift 1 px, glow and shift the gradient;
    on press they shrink to 98 %.
  - Secondary buttons are dark glass and take a soft gradient tint on hover.
  - Pressed toggles (`aria-pressed="true"`) light up with the gradient.
  - Disabled buttons are calm but readable, with a dashed outline.
- **Rows of buttons** become even tiles that wrap (`auto-fit`, at least 118 px each) instead of
  squeezing.
- **Tabs.** The selected tab has a gradient underline that grows from the middle. When you switch
  tabs, the new page rises gently into place (staggered by 40 ms).
- **Fields.** Rounded, with an indigo focus ring.
- **Notes.** The app's status notes show two quiet lines; the full text appears on hover or
  focus. Warnings and errors always show in full.
- **Dialogs.** They open with a short scale-and-fade over a blurred backdrop.

## `ui/help.js`: tooltips and "!"

- **Tooltips.** Hovering a control that has a description (its `title`, or an entry in
  `ui/help/catalog.json`) shows the first sentence of it in a small tooltip after about 0.4 s.
  Keyboard focus shows it too. The browser's own tooltip is held back while ours shows, and the
  control's title is given back when it hides, so code that reads or sets titles is unaffected.
- **"!" in a tooltip.** It opens a pop-up with the full description and, for the main features,
  a picture of what it does. The pictures are in `ui/help/`. Esc, the × or a click outside
  closes it, and focus returns to the control. F1 opens it for the control under the pointer.
- **Panel "!".** A panel's long explanatory notes are folded into one "!" beside its title. The
  pop-up shows the notes for what is on screen now.
  - Only plain text folds: a note with an id, data attributes, a role or a live region, or with a
    control or link in it, stays where it is.
  - If the app later writes into a folded note (a status), the note comes back by itself.
- **The catalog** (`ui/help/catalog.json`) gives a description to buttons that had none, keyed
  by element id (the top tabs by `tab:<name>`), plus the pictures: `{text, img, caption}`.

## `ui/sections.js`: grouped, foldable panels

- **Folding.** Every side panel folds open and closed from its title. Click it, or use Enter or
  Space. It slides smoothly and a chevron turns. Each panel remembers how you left it.
  - Rarely needed panels start folded the first time: Large road areas, Project Area, Layout,
    Decals, Bridges, HTML scene objects, Priming results, Junctions, Photo render, Baked light,
    Look, Ground plane, Linked HTML, and Layout surfaces.
  - A folded panel opens by itself when the app shows something new inside it.
- **Groups.** Panels stand in named groups in workflow order:

  | Tab | Groups |
  |---|---|
  | Generate | **Map** (Imported 3D scene, Input, Large road areas, Project Area, Layout) → **Objects & plants** → **Roads & generate** (Settings, Decals, Bridges) → **Review** |
  | 3D | **Scene** → **Light & sky** → **View & render** |
  | Train | **Teach**; **Check** → **Results** |

  - A group's heading folds or opens all its panels and shows how many are open.
  - Panels are ordered with CSS `order`; none is moved in the page.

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
