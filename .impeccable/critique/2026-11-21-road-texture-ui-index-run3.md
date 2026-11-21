---
target: "Road Texture Agent app: Generate and 3D tabs (road_texture/ui/index.html)"
date: 2026-11-21
total_score: 24
max_score: 40
na_heuristics: ""
p0_count: 0
p1_count: 2
method: "dual-agent; Impeccable detector blocked by session policy, replaced by Playwright measurements"
note: "Third run, after PR #97. Same full workspace as run 2 (21/40), so the two compare like for like. Written by hand: the storage helper is part of the blocked engine."
---

# Critique, run 3: Road Texture Agent, Generate and 3D tabs

## Heuristic scores

| # | Heuristic | Score | Key issue |
|---|---|---|---|
| 1 | Visibility of System Status | 2 | Opening a scene is silent for 40–60 s while it builds; "Drag: pan" shown on 3D |
| 2 | Match System / Real World | 2 | Jargon; Plants draw-call stats; scenes told apart only by an id |
| 3 | User Control and Freedom | 2 | No undo for placement edits |
| 4 | Consistency and Standards | 3 | Four folding styles; Export for mobile looks ready while Export web scene waits |
| 5 | Error Prevention | 2 | Generate 3D scene and Export for mobile enabled with nothing to work on |
| 6 | Recognition Rather Than Recall | 2 | Main actions out of view on load; 3D model settings live on Generate |
| 7 | Flexibility and Efficiency | 2 | No shortcuts for the main actions |
| 8 | Aesthetic and Minimalist Design | 3 | Repeated status lines; 2D card on the 3D tab |
| 9 | Error Recovery | 3 | Amber reasons work (lenient: no real error seen) |
| 10 | Help and Documentation | 3 | Panel "!" notes don't name their control |
| **Total** | | **24/40** | **Acceptable** |

## Measurements (Playwright, 1440x900)

| | Generate | 3D | Train |
|---|---|---|---|
| Enabled text below 4.5:1 | 0 | 0 | 0 |
| Text under 11px | 0 | 0 | 0 |
| Controls with no name | 0 | 0 | 0 |
| Keyboard order jumps | 0 | 0 | 0 |
| Tooltip coverage | 100% | 100% | 100% |
| Gradient buttons when not ready | 0 | 0 | 0 |
| Targets under 24 px | 2 | 4 | 0 |

New findings:
- The sticky Generate texture passes over 18 controls as the column scrolls.
- The hidden tooltip's "!" button stays in the keyboard order after a tooltip has shown.

## Priority issues

1. **[P1] Main actions out of view when a tab opens**
   - Generate texture is at 1,379 px; Export web scene is at 2,829 px.
   - The sticky band covers controls as the column scrolls.
   - Command: layout.
2. **[P1] Opening a scene looks frozen for 40–60 s**
   - Command: harden.
3. **[P2] Panel "!" notes don't name their control; tooltip lines cut mid-phrase**
   - Command: clarify.
4. **[P2] On the 3D tab, the bottom card shows 2D data and the status bar says "Drag: pan"**
   - Command: distill.
5. **[P2] Export inconsistencies**
   - Export for mobile looks ready with nothing to export.
   - The mobile checkbox sits below the button it changes.
   - Select values are cut off.
   - Command: polish.

## Persona red flags

- **Alex (power user):** no shortcuts; long columns; no undo for placements.
- **Sam (keyboard and screen reader):** the load is not announced; a hidden "!" takes focus; faint disabled outlines.
- **Nadia (teammate):** "alpha map"; two scene ideas; help notes with no subject.
- **Client handoff:** two mobile routes; no guidance for phones on the export choices.

## Questions

- Should the Generate column open on Input → Generate texture?
- Could the 3D bottom card become the scene's own status?
- Should scene names be required, or the list sorted by recent?
- Are "Independent imported scene" and "3D scene" one idea split in two?
