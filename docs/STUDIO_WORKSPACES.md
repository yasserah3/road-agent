# Independent studio documents and bulk foliage

Buildings, Foliage and Assets now switch between independent document workspaces. Each category remembers its active document, model, undo/redo stacks, floor selection/visibility and camera position/target. The document row directly beneath the category tabs provides **+ New tab**, selection and closing. Closing a tab saves first and leaves the source in the library. The existing name field renames its document tab. Open document IDs and camera views are remembered locally across reloads.

A category switch or document switch waits for the existing revisioned save queue. A failed save keeps the current document active. Mesh requests are cancelled when the document changes so a delayed response cannot put geometry into another viewport. Old mixed designs are preserved; opening one for a different category creates an independent filtered source with its own identity and object link.

## Bulk foliage

The following come from the named source Blender assembly objects, matched to reusable kit meshes by mesh data identity. Their authored position, rotation, tilt and scale are retained:

| Preset | Complete crown components | Complete plant components |
| --- | ---: | ---: |
| Date palm | 28 | 29 |
| Washingtonia | 35 | 36 |
| Sidr | 10 | 11 |
| Samur | 5 | 6 |
| Neem | 9 | 10 |

**Trunks** places a trunk. **Branch crowns** places an entire named crown attached to a trunk in one click. **Complete trees** places the whole palm or tree in one click. A bulk crown or plant remains one selectable design record, so moving, rotating, scaling, replacing and deleting it affects the entire assembly. Attached crowns follow their parent trunk's position, rotation and height.

**Grass patches** offers all six grass variants as procedural 3 × 3 patches, each placed as one record, and the source's authored mixed-grass arrangement. The individual clumps retain all their source blades. **Single parts** remains available for individual components.

Blender may leave `matrix_world` unevaluated for objects in excluded presentation collections. The assembly converter therefore composes their authored local transforms and parent transforms directly. `scripts/export_foliage_assemblies.py` emits component matrices and independently computed source bounds. It runs from the main library preparation script with factory startup and auto execution disabled. Tests verify counts, crown elevations/spread, matching bounds, attachment movement and saved/exported bulk meshes.

## Zoom and shortcuts

Dynamic Creation now uses a cursor-centred wheel handler. It translates the camera and its look target together instead of dollying toward a fixed orbit pivot, so the old pivot cannot stop zoom. Its near clip distance can reduce to 5 mm for small foliage details, with a 4 cm camera ground clearance. Existing plan/drawing tools retain their own view framing.

Number keys follow the tool buttons' displayed badges. In Foliage: **1 Trunks, 2 Branch crowns, 3 Grass patches, 4 Complete trees, 5 Select / move, 6 Single parts**. In Assets: **1 Basketball, 2 Pool, 3 Football, 4 Select / move**. Buildings uses the active visible construction toolbar; the tenth shortcut uses **0**. Shortcuts do not activate while typing in inputs/selects/editable content, in a dialog, on key repeat, or with Ctrl/Alt/Meta modifiers.

Validation includes independent per-category and per-document models/history/cameras, save refusal, reopening saved document sessions, non-destructive legacy splitting, zoom past the old pivot, typing-safe shortcuts, exact source assembly bounds and real bulk object publishing. Browser checks cover isolated palm/grass/crown documents, keyboard placement/select switching and close grass zoom.
