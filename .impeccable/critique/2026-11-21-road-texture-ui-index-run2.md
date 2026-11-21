---
target: "Road Texture Agent app: Generate and 3D tabs (road_texture/ui/index.html)"
date: 2026-11-21
total_score: 21
max_score: 40
na_heuristics: ""
p0_count: 0
p1_count: 3
method: "dual-agent; Impeccable detector blocked by session policy, replaced by Playwright measurements"
note: "Second run, after PR #96. A different workspace (12 saved scenes, 8 plants, placed objects), so not like-for-like with run 1 (22/40, empty workspace). Written by hand: the storage helper is part of the blocked engine."
---

# Critique, run 2: Road Texture Agent, Generate and 3D tabs

## Heuristic scores

| # | Heuristic | Score | Key issue |
|---|---|---|---|
| 1 | Visibility of System Status | 2 | No line when a saved scene opens; "Ready." while plants load; 2D Result info shown on 3D |
| 2 | Match System / Real World | 2 | Alpha map, Pins, Active Areas, Independent imported scene, KTX2 UASTC |
| 3 | User Control and Freedom | 2 | No undo for placements or for group folding |
| 4 | Consistency and Standards | 3 | Project Area disabled buttons not dashed; Layout is both a panel and a tab |
| 5 | Error Prevention | 1 | Export web scene glows with no scene and no name; Generate 3D scene enabled with no texture; identical scene names |
| 6 | Recognition Rather Than Recall | 2 | Generate texture 2,337 px down; scenes told apart only from memory |
| 7 | Flexibility and Efficiency | 2 | No shortcuts for the main actions |
| 8 | Aesthetic and Minimalist Design | 2 | Generate column 4.6 screens; Foliage has 39 controls |
| 9 | Error Recovery | 2 | The empty-state line points to an action that may fail |
| 10 | Help and Documentation | 3 | Every ordinary control has help; some tooltips add nothing |
| **Total** | | **21/40** | **Acceptable** |

## Measurements (Playwright, 1440x900)

Disabled buttons are exempt and not counted.

| | Generate | 3D | Train |
|---|---|---|---|
| Text below 4.5:1 | 0 | 0 | 0 |
| Text under 11px | 0 | 0 | 0 |
| Controls with no name | 0 | 0 | 0 |
| Focus stops on hidden controls | 0 | 0 | 0 |
| Gradient buttons | 0 | 1 | 0 |
| Targets under 24 px | 18 | 4 | 0 |

- Focus order jumps back up to group headings, because the groups are ordered with CSS.
- The sticky Generate texture overlaps the first rows of Settings.

## Priority issues

1. **[P1] Main actions look ready when they aren't**
   - Export web scene glows with no scene and an empty name.
   - Generate 3D scene is enabled with no texture.
   - The empty-view line makes a promise that may fail.
   - Command: harden.
2. **[P1] Generate texture is still far down in a real workspace**
   - It sits after Objects and 8 Foliage cards.
   - It sticks only while Settings is on screen, and covers rows.
   - Command: layout.
3. **[P1] The 3D tab's order fights the workflow**
   - Web export sits inside "3D scene", in the first group.
   - Two mobile routes; the toolkits sit between the export button and its options.
   - Commands: layout, clarify.
4. **[P2] Keyboard order jumps to group headings**
   - Command: harden.
5. **[P2] Scene identity and status**
   - Identical scene names.
   - No "finished loading" signal.
   - 2D Result info shown on the 3D tab.
   - Commands: clarify, polish.

## Persona red flags

- **Alex (power user):** about 3 screens of scrolling to Generate texture; no shortcuts; no undo for placement edits.
- **Sam (keyboard and screen reader):** 72 stops before Generate texture; the order jumps; 8 plant-card fields without labels.
- **Nadia (teammate):** Alpha map and Street mask are the same input; two scene ideas with no explanation; jargon.
- **Priya (client deadline):** two mobile export routes; cut-off select labels; no "finished loading" signal.

## Questions

- Should Export web scene ever glow with nothing to export?
- Why does Generate texture come after eight plant cards?
- What should Result info show on the 3D tab?
- Could the group headings become the workflow rail?
