# Development checkpoint — 2 November 2026

This is the saved handoff before switching from Dynamic creation work to updates of the main Road Agent system.

- Repository: [yasserah3/road-agent](https://github.com/yasserah3/road-agent).
- Branch: `main`.
- Last application merge: `8aa6e7af84bdbc9f5f3ba37d14400e2c0cec537e` (PR #16, including the stair visibility fix).
- Checkpoint tag: `checkpoint/dynamic-creation-pr16-2026-11-02`. The tag includes this documentation; application code matches the merge above.
- Local application: `http://127.0.0.1:8766/`.
- Next area of work: the main system. No specific main-system change has been requested or implemented yet.

## Completed and merged steps

| PR | Completed work | Detail |
| --- | --- | --- |
| [1](https://github.com/yasserah3/road-agent/pull/1) | Dynamic creation interface | [Interface](docs/STEP1_INTERFACE.md) |
| [2](https://github.com/yasserah3/road-agent/pull/2) | Versioned building data model | [Model](docs/STEP2_BUILDING_MODEL.md) |
| [3](https://github.com/yasserah3/road-agent/pull/3) | Hollow rooms, four real walls and slab | [Rooms](docs/STEP3_HOLLOW_ROOM.md) |
| [4](https://github.com/yasserah3/road-agent/pull/4) | Doors/windows with actual wall openings | [Openings](docs/STEP4_DOORS_WINDOWS.md) |
| [5](https://github.com/yasserah3/road-agent/pull/5) | Interior/exterior/floor finishes and modular catalog | [Finishes](docs/STEP5_MATERIALS_STYLES.md) |
| [6](https://github.com/yasserah3/road-agent/pull/6) | Multiple road placements, object updates and export | [Road integration](docs/STEP6_ROAD_INTEGRATION.md) |
| [7](https://github.com/yasserah3/road-agent/pull/7) | Joined rooms, shared walls and multiple storeys | [Storeys](docs/STEP7_JOINED_ROOMS_STOREYS.md) |
| [8](https://github.com/yasserah3/road-agent/pull/8) | Foundations, decks and fences | [Site features](docs/STEP8_FOUNDATIONS_DECKS_FENCES.md) |
| [9](https://github.com/yasserah3/road-agent/pull/9) | Drawn interior walls and independently finished room floors | [Wall drawing](docs/INTERIOR_WALL_DRAWING.md) |
| [10](https://github.com/yasserah3/road-agent/pull/10) | Corner/wall room drags forming two/three new walls | [Room drags](docs/CORNER_WALL_ROOM_DRAG.md) |
| [11](https://github.com/yasserah3/road-agent/pull/11) | Dragged interior/exterior columns, cladding and balconies; interior balcony recesses; camera/connecting-door/slab fixes | [Architecture](docs/COLUMNS_CLADDING_BALCONIES.md), [Wall/door workflow](docs/WALL_VIEW_AND_CONNECTING_DOORS.md), [Slabs](docs/STOREY_SLAB_JUNCTIONS.md) |
| [12](https://github.com/yasserah3/road-agent/pull/12) | Flat, gable, hip and shed roofs with height/slope control | [Roofs](docs/REAL_ROOFS.md) |
| [13](https://github.com/yasserah3/road-agent/pull/13) | Straight/L/U stairs, placement, upper slab openings and floor visibility controls | [Stairs](docs/INTERIOR_STAIRS.md) |
| [14](https://github.com/yasserah3/road-agent/pull/14) | Flight railings: styles, height, sides and materials | [Railings](docs/STAIR_RAILINGS.md) |
| [15](https://github.com/yasserah3/road-agent/pull/15) | Independent upper-floor stair-opening guards | [Opening guards](docs/STAIR_OPENING_GUARDS.md) |
| [16](https://github.com/yasserah3/road-agent/pull/16) | Spiral stairs and restoration of floor visibility after Finish | [Spirals](docs/SPIRAL_STAIRS.md) |

## Behavior to preserve

Buildings retain stable identities and revision-aware save behavior. Separate room floor finishes, shared-wall ownership, hosted openings, source-object links, existing road placements and export materials must survive future work. Building schema version 2 remains backward compatible through optional roof/stair/architecture settings.

Stair placement temporarily isolates the active source storey. Finish, Escape and switching tools restore the original storey visibility and manually hidden floors. The visibility snapshot is independent of camera restoration. This fixes the floating single-storey view reported after spiral placement.

Spirals make one full turn and use a rectangular L-shaped slab opening with an intact upper landing. Their centre-column radius is outer radius minus flight width. They do not provide a circular slab cut or variable sweep. General diagonal room networks, intersecting roof valleys, custom rail profiles, structural/compliance calculations and full walking-headroom checks are not implemented.

## Validation at this checkpoint

Last verified total: **265 distinct automated checks — 131 Python and 134 JavaScript**. Full Python discovery reports 135 because four inherited baseline checks run twice. The full Python suite passed for the spiral implementation; focused spiral checks passed after follow-up geometry validation. All JavaScript tests passed after the final floor-visibility fix. UI syntax checks and `git diff --check` passed. Feature documents record browser checks and screenshots.

This does not establish a complete trained road-generation workflow with representative production data, external downloader behavior, large-city performance or cross-version compatibility. Historical recovery/analysis documents describe earlier snapshots and must not override current source and tests.

```powershell
.\.venv\Scripts\python.exe -m unittest discover -s tests -p '*_test.py'
Get-ChildItem tests -Filter '*.test.mjs' | ForEach-Object { node $_.FullName; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE } }
```

Tests use isolated workspaces. The framework currently emits an HTTPX/Starlette test-client deprecation notice; this did not fail the checks.

## Local data and resuming

The runtime workspace is `road_texture/workspace/`, selected explicitly when launching the local app. User buildings, trained memory, imported objects and generated assets are ignored by Git. **This Git checkpoint saves source and development notes, not a backup of runtime data.** `.dev-workspace/` holds disposable tests/logs. Do not replace either workspace with a test fixture.

Read [Main system handoff](docs/MAIN_SYSTEM_HANDOFF.md) before making the next requested main-system change. Keep this checkpoint tag immutable. To inspect the checkpoint later without changing the current worktree:

```powershell
git show checkpoint/dynamic-creation-pr16-2026-11-02:CHECKPOINT.md
```

If an isolated historical checkout is needed, create a separate worktree from that tag; do not reset the user's active workspace or runtime data.
