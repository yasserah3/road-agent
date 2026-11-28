---
version: 1
slug: "plugins-3dsmax"
primary_target: "plugins/3dsmax"
related_targets: []
---

## Scope

The Road Agent ERT window inside 3ds Max 2025+ (a dockable Qt panel). Mode: Operate. Users: the archviz artists of the team, baking interiors floor by floor for Road Agent's Baked ERT section. Task: set the floors, fill each with Objects, Walls and Interiors from the viewport selection, choose the maps, bake a floor or all, download one .ert per floor. Constraints: native to Max's dark UI, Road Agent family accent, no paragraphs on the panel (tooltips carry explanations), states for empty, baking, baked, failed.

## Adaptations

- Baked is shown by the level marker filled signal-cyan (with "Baked hh:mm" on the floor line) in place of a separate dot.
- The bake dialog's commit button carries the gradient: it is that window's one main action (DESIGN.md, the One Main Action Rule).
- Neutrals come from 3ds Max's own palette when the window runs inside it (dark or light theme); the preview uses neutral greys.

## Direction contract

THESIS: The window is the building's section: floors stack as they stand, the top floor first and the ground floor resting on the footer. It refuses Render To Texture's tabbed grid of options.

OWN-WORLD: 3ds Max's own dark neutrals for ground and fields; Road Agent survey-indigo for focus and selection; the indigo-cyan gradient only on Bake all and on progress; signal-cyan dot for baked, coral for failed; IBM Plex Sans 11-13 px; a drawn architectural level marker per floor on a thin elevation rail.

STORY: The artist sees the building's floors, fills each from the viewport, bakes, and takes the files to Road Agent.

FIRST VIEWPORT: Header: title, floor stepper. Body: the stack, each floor a row (level marker, name, object count, state, Bake floor, Download); expanded, its three group rows with Add selected. Footer: progress line while baking, Download all, Bake all (gradient, right).

FORM: section stack, 1 of 1; seed: none (pinned) "for every floor a root hierarchy is created and then under every floor i can then expand and then hit the add objects button ... for every floor i can do the same with walls and interiors then hit either bake all in the footer of the window or hit bake floor under every floor".

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
