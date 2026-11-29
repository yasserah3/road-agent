---
name: Road Texture Agent
description: A calm night workstation for turning real places into textured 3D road scenes.
colors:
  night-slate: "#0B1120"
  panel-slate: "#111a2e"
  raised-slate: "#18223a"
  well-slate: "#0c1427"
  hairline: "#243049"
  moonlight-ink: "#e2e8f0"
  muted-slate: "#94a3b8"
  faint-slate: "#8a96b2"
  survey-indigo: "#6366f1"
  indigo-ink: "#a5b4fc"
  focus-indigo: "#818cf8"
  signal-cyan: "#22d3ee"
  alert-coral: "#f87171"
  done-mint: "#34d399"
  caution-amber: "#fbbf24"
typography:
  headline:
    fontFamily: "IBM Plex Sans, Inter, system-ui, sans-serif"
    fontSize: "17px"
    fontWeight: 600
    lineHeight: 1.3
  title:
    fontFamily: "IBM Plex Sans, Inter, system-ui, sans-serif"
    fontSize: "14px"
    fontWeight: 600
    lineHeight: 1.3
    letterSpacing: "0.01em"
  body:
    fontFamily: "IBM Plex Sans, Inter, system-ui, sans-serif"
    fontSize: "13.5px"
    fontWeight: 400
    lineHeight: 1.45
  note:
    fontFamily: "IBM Plex Sans, Inter, system-ui, sans-serif"
    fontSize: "12px"
    fontWeight: 400
    lineHeight: 1.45
  label:
    fontFamily: "IBM Plex Sans, Inter, system-ui, sans-serif"
    fontSize: "11px"
    fontWeight: 600
    lineHeight: 1.2
    letterSpacing: "0.12em"
  mono:
    fontFamily: "IBM Plex Mono, ui-monospace, monospace"
    fontSize: "12.5px"
    fontWeight: 400
    lineHeight: 1.45
rounded:
  sm: "8px"
  tip: "10px"
  md: "12px"
  lg: "16px"
  full: "9999px"
spacing:
  gutter: "6px"
  sm: "8px"
  md: "12px"
  panel: "14px"
components:
  button-primary:
    backgroundColor: "#4f46e5"
    textColor: "#ffffff"
    rounded: "{rounded.sm}"
    padding: "9px 12px"
    typography: "{typography.body}"
  button-action:
    backgroundColor: "#1c2350"
    textColor: "#e0e7ff"
    rounded: "{rounded.sm}"
    padding: "9px 12px"
  button-selected:
    backgroundColor: "#262f5c"
    textColor: "#ffffff"
    rounded: "{rounded.sm}"
  button-secondary:
    backgroundColor: "{colors.raised-slate}"
    textColor: "{colors.moonlight-ink}"
    rounded: "{rounded.sm}"
    padding: "9px 12px"
  button-disabled:
    backgroundColor: "{colors.well-slate}"
    textColor: "#56627b"
    rounded: "{rounded.sm}"
  field:
    backgroundColor: "{colors.well-slate}"
    textColor: "{colors.moonlight-ink}"
    rounded: "{rounded.sm}"
  panel:
    backgroundColor: "{colors.panel-slate}"
    rounded: "{rounded.md}"
    padding: "0 14px 14px"
  tooltip:
    backgroundColor: "{colors.raised-slate}"
    textColor: "{colors.moonlight-ink}"
    rounded: "{rounded.tip}"
    padding: "8px 10px 8px 12px"
  help-badge:
    textColor: "#c7d2fe"
    rounded: "{rounded.full}"
    size: "24px"
  group-heading:
    textColor: "#7d8bb0"
    typography: "{typography.label}"
---

# Design System: Road Texture Agent

## Overview

**Creative North Star: "The Night Survey Desk"**

Road Texture Agent looks like a mapping workstation at night. The scene in the viewer is the
bright thing. The tools around it sit in deep slate and glow only where they matter: the action
to take, the job that is running, the help that is one "!" away. The room is dark so the work can
be seen.

It is a dense tool for daily use. Three columns (tools, viewer, tools) sit over a console. The
panels stand in named groups in workflow order and fold away when they are not needed. Text is
kept to a minimum: labels are short, and explanations live in tooltips and "!" pop-ups with
pictures. Motion is soft and responsive, never showy. It confirms a press, shows progress and
settles a new page. It respects reduced motion.

**Key Characteristics:**
- A deep night-slate base with faint indigo and cyan glows in opposite corners.
- One indigo→cyan gradient as the signature: on each tab's one main action and on progress, nowhere else.
- Rounded glass panels with a hairline border and a soft shadow.
- Little visible text; help comes from tooltips and the "!" badge.
- Soft, quick motion (150–320 ms) on one ease-out curve.

## Colors

Cool, low-saturation slates carry everything. One indigo and one cyan supply the light.

### Primary
- **Survey Indigo** (`survey-indigo`): the start of the signature gradient, and the hue of every
  ordinary action (as a tint) and of the selected look. Checkboxes use it as their accent colour.
- **Focus Indigo** (`focus-indigo`): focus rings, field focus borders, range sliders, the tab
  underline and the panel-title mark.
- **Indigo Ink** (`indigo-ink`): text and lines on dark that must read as "indigo": the selected
  outline, the busy spinner, "Change" links and the hover colour of a fold chevron.

### Secondary
- **Signal Cyan** (`signal-cyan`): the end of the signature gradient. It is also the "something
  is running" colour: the pulsing status dot, the glow on progress bars, the work strip.

### Tertiary
- **Done Mint** (`done-mint`): finished jobs and confirm buttons (paired with cyan in a gradient).
- **Alert Coral** (`alert-coral`): stopped jobs, errors and destructive buttons (with an
  orange gradient).
- **Caution Amber** (`caution-amber`): the engine status light and warnings.

### Neutral
- **Night Slate** (`night-slate`): the page background behind everything.
- **Panel Slate** (`panel-slate`) → **Raised Slate** (`raised-slate`): panel glass (a top-to-bottom
  gradient between them), secondary buttons and tooltips.
- **Well Slate** (`well-slate`): the sunken surface of fields, selects and disabled buttons.
- **Hairline** (`hairline`): every border and divider.
- **Moonlight Ink** (`moonlight-ink`): primary text. **Muted Slate** (`muted-slate`): notes and
  secondary text. **Faint Slate** (`faint-slate`): small print, captions, slider values and counts
  (at least 4.5:1 on every surface it sits on).

### Named Rules

**The One Main Action Rule.** Each tab has one main action, and only it carries the gradient:
Generate texture (Generate), Export web scene (3D), Train on pairs (Train), Generate surface
(Layout), Recalculate (Memory). Progress (job bars, the work strip, a busy shimmer) is the only
other place the gradient appears. Every other action is tinted glass; static text, panel bodies,
tabs, badges and decoration never carry it.

**The App Variables Rule.** Colours are set by redefining the app's own variables (`--app`,
`--panel`, `--line`, `--blue`, …) in `theme.css`, so every module follows. Never hard-code a new
palette inside a module.

## Typography

**Body Font:** IBM Plex Sans (with Inter and system-ui as fallbacks)
**Label/Mono Font:** IBM Plex Mono, for the console, readouts and key/value data

**Character:** Plex is a technical, even, humanist sans. It reads as a precise instrument without
coldness, and its mono twin makes logs and numbers line up.

### Hierarchy
- **Headline** (600, 17px, 1.3): the title of a help pop-up. It is the largest text in the tool.
- **Title** (600, 14px): panel titles, each with a small indigo mark at its left edge.
- **Subheading** (600, 13px): headings inside a panel (Lanes, 3D model, Web export…). Every one
  reads the same; in long panels they fold what follows them.
- **Body** (400, 13.5px, 1.45): controls, labels and values. Buttons use weight 550.
- **Note** (400, 12px, 1.45, Muted Slate): status notes, clamped to two lines until hover or focus.
- **Label** (600, 11px, letter-spacing 0.12em, uppercase): group headings in a column, followed
  by a fading indigo rule.
- **Mono** (400, 12.5px): the console log and data readouts.

### Named Rules

**The Small Print Rule.** Sizes stay between 11px and 17px. Rank comes from weight, colour and
case, not from large type. The scene is the only big thing on screen.

## Layout

- **The workspace** is a fixed grid: a 290px tool column, the viewer, another 290px tool column,
  over a 190px console row. A 46px top bar holds the name, the tabs and the engine light.
- **Spacing:** cells and panels sit 6px apart (`gutter`). Panels have 14px inner padding. Rows
  of buttons wrap into even tiles at least 118px wide (90px in three-up rows), 8px apart.
- **Columns** scroll on their own. Each holds labelled groups, which hold foldable panels in
  workflow order. Order is set with CSS `order`; panels are never moved in the page.
- **Safe areas:** padding honours the safe-area insets for phones and notched screens.

## Elevation & Depth

The system is layered with soft lift. Depth comes from tonal glass (a panel's gradient from Panel
Slate to Raised Slate), a hairline border and one large soft shadow. Interaction adds glow:
primary buttons carry an indigo glow that grows on hover. Pop-ups sit over a blurred, darkened
backdrop. A folded panel drops its shadow and sits flat.

### Shadow Vocabulary
- **Panel shadow** (`box-shadow: 0 10px 30px -14px rgba(2,6,23,.9), 0 1px 0 rgba(255,255,255,.03) inset`):
  every panel at rest.
- **Indigo glow** (`box-shadow: 0 6px 22px -8px rgba(99,102,241,.65)`): primary buttons, pressed
  toggles and "!" badges.
- **Hover glow** (`box-shadow: 0 10px 26px -10px rgba(99,102,241,.8)`): a primary button under the
  pointer.
- **Pop-up shadow** (`box-shadow: 0 30px 80px -24px rgba(2,6,23,1)`, plus the indigo glow): help
  cards.

### Named Rules

**The Glow Is Feedback Rule.** Coloured glow appears only on interactive elements, and grows only
in response to hover, press or a running state. Static surfaces get only the neutral shadow.

## Shapes

- **Corners** are gently rounded at three steps: 8px for controls, 12px for panels and 16px
  for dialogs and help cards. Tooltips and segmented controls sit between, at 10px. Status dots,
  "!" badges and the pop-up close button are full circles.
- **Borders** are 1px hairlines. A disabled button gets a dashed outline, so it reads as "not
  now" rather than as broken.
- **Selected** things (toggles, segments, cards, layers, rows) all share one look: an indigo
  tint with a full 1px Indigo Ink outline. Never a bar down one side.

## Components

### Buttons
- **Shape:** gently rounded (8px), padding 9px 12px, weight 550. Three tiers:
- **Main action** (one per tab): the indigo→cyan gradient, deep enough for white text (`#4f46e5`
  → `#2563eb` → `#0e7490`, 5:1 or more), with the indigo glow. On hover it lifts 1px, the
  gradient drifts and the glow grows; on press it shrinks to 98% for 80ms. Not ready yet: a
  dashed indigo outline on a faint tint, so it still reads as the main one, waiting. Generate
  texture and Export web scene sit in a footer pinned to the foot of their column, in view the
  whole time the tab is open (the column's content ends above it). A main
  action that can be pressed but has nothing to work on yet (Export web scene with no scene or
  no project name) shows the same waiting look, and its tooltip says why.
- **Action:** an indigo-tinted glass fill with a half-strength indigo border and pale indigo text.
  Hover deepens the tint and lifts 1px.
- **Secondary:** dark glass (Raised Slate) with a hairline border and Moonlight Ink text. On hover
  the border turns indigo and a soft tint appears.
- **Selected** (`aria-pressed="true"`): the one selected look (see Shapes), never the gradient.
- **Disabled:** Well Slate with a dashed hairline and dim text; no glow, no lift. Its tooltip
  says why it is off, first, in amber.
- **Busy:** while its work runs, the label hides under a two-tone indigo/cyan spinner. When the
  work ends, a mint ring pulses once.
- **Destructive / confirm:** a deep red→orange or green→teal gradient, only where a button takes
  something away (red) or confirms (green). "Apply and generate again" is an ordinary action.

### Inputs / Fields
- **Style:** a sunken Well Slate surface with a hairline border and 8px radius. On hover the
  border brightens slightly.
- **Focus:** a Focus Indigo border plus a 3px indigo ring at 25% opacity. Every select and text
  field in a panel matches, including fields that modules build themselves.

### Cards / Containers (panels)
- **Corner style:** 12px.
- **Background:** a glass gradient from Raised Slate to Panel Slate, slightly translucent.
- **Shadow:** the panel shadow.
- **Border:** a 1px hairline.
- **Title:** 14px/600, with a 3×14px indigo mark at the left. A "!" badge sits right beside
  the title when the panel has folded help. A chevron on the right turns when the panel folds,
  and the body slides closed over 320ms.

### Navigation (tabs)
- Muted text, weight 500, in the top bar. On hover an indigo underline grows to 35% from the
  middle. The selected tab is white with the full underline. Arrow keys, Home and End move
  between tabs. The build tag beside the name shows only when you point at it. A new page rises 6px into place,
  with its columns staggered by 40ms.

### Help: tooltip and "!" pop-up (signature)
- **Tooltip:** a small glass card (10px radius, an indigo border at 35%), 12.5px text. It appears
  after about 0.4s with a short rise, beside the side column (over the viewer) so it hides no
  neighbouring control. It shows the first sentence of the control's help, plus a "!" badge. A
  control just clicked shows none until the pointer leaves it.
- **"!" badge:** a 24px circle with an indigo outline and a pale "!". On hover it fills with the
  gradient and scales to 110%.
- **Pop-up:** a centred 560px card over a blurred backdrop. It has a 17px headline led by an
  outlined "!", an optional picture with a caption, and full help text in 13px at line-height
  1.6. The close button turns 90° on hover. Esc, the × or a click outside closes it.

### Progress (signature)
- **Job bar:** a 3px bar under each running console line, filled to its percentage with a flowing
  indigo→cyan gradient and a cyan glow. While the share is unknown, a third-width segment
  sweeps instead. The line flashes mint when the job finishes and coral when it stops.
- **Work strip:** a 2px gradient sweep under the top bar while anything runs, together with a
  pulsing cyan dot in the status bar.
- **Viewer shimmer:** a slow diagonal indigo/cyan sheen over the viewer being filled.

### Empty states
- A viewer with nothing in it says what to do first in one centred line, e.g. the 3D view: "No
  scene yet · Open a saved scene, or Generate 3D scene from your last texture." No stray boxes
  before a picture is drawn.

### Main-action footer
- A slim bar pinned to the foot of a side column, on the page colour with a hairline glow at its
  top, holding the tab's one main action at full width. Nothing scrolls under it at rest.

### Scene card
- On the 3D tab the bottom-right card summarises the scene (scene, objects, plants, baked light,
  export readiness) in the mono key/value style of the info card.

### Long lists
- A list of more than three (objects, plants) gets a counted heading ("Plants · 8") and starts
  folded, showing only the selected row. The heading folds and opens it.

### Group heading
- Uppercase 11px/600 labels with wide tracking and a fading indigo rule. Clicking one folds or
  opens the whole group, and the heading shows how many of its panels are open.

### Host-embedded surfaces
A surface that lives inside another program wears that program's neutrals and keeps Road
Agent's accents. First case: the Road Agent ERT window, a Qt panel docked in 3ds Max
(`plugins/3dsmax/RoadAgentERT.bundle/Contents/scripts/RoadAgentERT/ui.py`). The night base,
the glass and the glows of the web app do not travel there; the rules for the app's own
variables (`theme.css`) and the night base apply to the web app only.

- **Neutrals:** read from the host's own palette at start (3ds Max's dark or light theme): its
  window colour is the ground, its base colour the fields, and the surface, raised, line and
  text steps are derived from them. Outside the host (the preview) the fallback greys are ground
  `#363636`, surface `#3e3e3e`, raised `#484848`, field `#2a2a2a`, line `#565656`, ink `#e8e8ec`,
  muted `#a9abb3`.
- **Accents stay:** survey-indigo for focus (2px Focus Indigo border) and selection (checked
  boxes, a selected segment's Indigo Ink outline, text highlight); the indigo→cyan gradient on the
  one main action of each window (Bake all in the footer, Bake in the maps dialog) and on progress;
  Signal Cyan for done, Alert Coral for failed, Caution Amber for warnings. Text in an accent still
  meets 4.5:1 on the host's surface it sits on.
- **Type:** IBM Plex Sans shipped with the plugin (Regular, Medium, SemiBold), at 11–13px: 12px
  body, 13px/600 title, 11px for meta, notes, tooltips and small buttons.
- **Level marker (signature):** the floors stand as a building's section. One continuous 1.4px
  section line runs down a 28px gutter from the top floor's marker to a ground line with five
  hatch strokes under it. Floors stack top first and rest on the footer. Each floor's marker is
  the architect's datum: a short line with a small triangle above it, Indigo Ink while waiting,
  filled Signal Cyan when baked, Alert Coral when failed, faint when empty or stopped. While a
  floor bakes, its segment of the line (from its marker to the floor below) fills with the
  gradient as it progresses.
- **Icons:** drawn in code, one stroke at 1.6px with round caps and joins, no fill; never an icon
  font or glyph.
- **Disabled:** dimmed the way the host dims its own buttons: a solid soft hairline on the card
  surface with faint text (a dashed outline reads as keyboard focus on Windows). Only while a bake
  runs does the main action keep its place as a solid Indigo Ink outline on a faint indigo tint
  (`rgba(99,102,241,.12)`) with indigo text, waiting; blocked or with nothing to do, it dims like
  the rest.
- **Shapes at host scale:** 6px corners on controls, 8px on floor cards, 1px borders; no shadow.

## Do's and Don'ts

### Do:
- **Do** keep the night base (`night-slate`) and let the viewer be the brightest area on screen.
- **Do** put new explanations in a tooltip or a "!" pop-up (`ui/help/catalog.json`), not as
  paragraphs on a panel.
- **Do** use the shared motion variables: 150ms fast, 220ms default, 320ms slow, all on
  `cubic-bezier(.22,.8,.24,1)`. Under `prefers-reduced-motion`, remove movement.
- **Do** keep hover lift at 1px and press at 98%: soft and responsive.
- **Do** make every new panel foldable and give it a place in its tab's groups; the last step
  of a tab (Export on 3D) is its last group.
- **Do** keep the page order the same as the order on screen, so the keyboard follows the eye.
- **Do** keep a visible focus ring (2px Focus Indigo with a 2px offset) on everything that
  takes focus, and nothing focusable inside a folded panel.
- **Do** keep text at 4.5:1 or more, nothing under 11px, and click targets at least 24px high.
- **Do** give every control a tooltip entry; a disabled one says why it is off.

### Don't:
- **Don't** put the gradient on anything but a tab's one main action and progress (The One Main
  Action Rule).
- **Don't** mark selection with a bar down one side; use the one selected look.
- **Don't** add type larger than 17px, or more colours outside this palette.
- **Don't** change element ids, handlers or layout that the app's code relies on to restyle
  something. Styling is additive, and loads last.
- **Don't** add glow to surfaces that don't respond to the user.
- **Don't** fold text that is part of a label (a "required" mark, a unit) into the "!".
- **Don't** let a disabled button look broken. Use the calm dashed style, never opacity alone.
