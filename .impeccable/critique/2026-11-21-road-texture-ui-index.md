---
target: "Road Texture Agent app: Generate and 3D tabs (road_texture/ui/index.html)"
date: 2026-11-21
total_score: 22
max_score: 40
na_heuristics: ""
p0_count: 0
p1_count: 3
method: "dual-agent; Impeccable detector blocked by session policy, replaced by Playwright measurements"
note: "Written by hand: the critique-storage helper is part of the blocked engine."
---

# Critique: Road Texture Agent, Generate and 3D tabs

## Heuristic scores

| # | Heuristic | Score | Key issue |
|---|---|---|---|
| 1 | Visibility of System Status | 3 | Disabled buttons don't say why; no 3D empty-state message |
| 2 | Match System / Real World | 2 | Alpha map / mask / street mask; "Generate" means 5 things; Generate texture inside "Settings" |
| 3 | User Control and Freedom | 2 | No undo for placement or rotation edits |
| 4 | Consistency and Standards | 2 | 4 selected-state looks; red on a non-destructive button; 3 subheading sizes |
| 5 | Error Prevention | 2 | Generate 3D scene and exports enabled with no texture, no scene and an empty required Project name |
| 6 | Recognition Rather Than Recall | 2 | About 45% of controls have no tooltip; folded panels hide their values |
| 7 | Flexibility and Efficiency | 2 | No shortcuts for Generate texture, Update view or Export; no arrow keys on tabs |
| 8 | Aesthetic and Minimalist Design | 2 | Settings panel 3,417 px / 69 controls; Traffic open by default; many glowing "!" |
| 9 | Error Recovery | 2 | Errors land in the console, far from their control |
| 10 | Help and Documentation | 3 | About 55% coverage; long help pop-ups |
| **Total** | | **22/40** | **Acceptable** |

## Measurements (Playwright, 1440x900; disabled buttons not counted)

| | Generate | 3D | Train |
|---|---|---|---|
| Text below 4.5:1 | 35 | 16 | 15 |
| Text below 11px | 33 (all in `#rmBox`) | 0 | 0 |
| Targets below 24 px | 24 | 37 | 4 |
| Controls with no name | 1 (`#swMax`) | 0 | 0 |

- Keyboard focus: a visible change on all 119 stops tested.
- No console or page errors.
- At 390x844 the top bar causes sideways scrolling (743 px wide).

## Priority issues

1. **[P1] Main actions buried and not ranked**
   - `#btnGenerate` is 3,682 px down, inside "Settings", and looks like the secondary buttons around it when disabled.
   - `#btnExportWeb` is a secondary button beside the toolkits.
   - "Import objects…" outranks "Generate 3D scene".
   - Commands: layout, distill.
2. **[P1] Accessibility**
   - Folded panels keep their controls focusable.
   - Labels on gradient buttons are 3.3 to 1.8:1.
   - Faint text `#64748b` is 3.6 to 4.0:1.
   - 9.5px and 10.5px text in `#rmBox`.
   - `#swMax` has no name; checkboxes are 13x13.
   - Commands: harden, audit.
3. **[P1] Help gaps**
   - About 45% of controls have no tooltip, including Alpha map, Coordinates, Load and the export selects.
   - The Project name "required" marker is folded away by help.js.
   - Disabled tooltips don't give a reason.
   - Commands: clarify, onboard.
4. **[P2] Inconsistent selected states, gradient overuse**
   - 4 selected-state styles.
   - Red on a non-destructive button.
   - 7 to 11 glowing "!" per column.
   - Commands: polish, quieter.
5. **[P2] Empty and first-run states**
   - Black 3D view with no guidance.
   - A 300x150 canvas artifact in the Generate and Train viewers.
   - "Needs engine" shown while the server is connected.
   - Traffic open with no lanes.
   - 2D "Result info" shown on the 3D tab.
   - A tooltip appears on page load.
   - Commands: onboard, polish.

## Persona red flags

- **Alex (power user):** scrolls about 3,700 + 1,100 px on every run; no shortcuts; no arrow keys on tabs.
- **Sam (keyboard and screen reader):**
  - Lands on invisible focus stops in folded panels.
  - Low-contrast labels on the main buttons.
  - Disabled reasons not linked to their buttons for screen readers.
  - `#swMax` has no name.
- **Nadia (teammate):**
  - Alpha map and Street mask are the same input under two names.
  - Generate texture is hidden under "Settings".
  - On the 3D tab, "Import objects…" looks like the start.
  - The required marker is folded away.
- **Owner's daily run:**
  - Two paths to the mobile export.
  - "Download 3D model" on Generate, web exports on 3D.
  - Folded panels hide the last choices.

## Minor observations

- Cut-off text:
  - Select values are cut off.
  - The "Minimum road width for markings (m)" label is cut to 78 px.
- Layout:
  - The Time-of-day buttons wrap 2 + 1.
  - The tooltip covers the button next to it.
- Style:
  - The build tag "v2026.10.18-coords20" in the top bar.
  - Subheadings at 12, 12.5 and 13 px.
  - The group counts are faint.

## Questions

- Why is Generate texture inside "Settings"?
- Should Web export be the 3D tab's final step and only primary button?
- Which "!" tells a new teammate where to start?
- Should the "3D model" settings live on Generate?
