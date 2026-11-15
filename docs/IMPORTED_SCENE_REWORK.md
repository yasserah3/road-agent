# Imported scenes: reworked workflow

The 3D tab imports Buildings, Streets and Assets. Layout surfaces have their own Layout tab.

## Import buildings

GLB imports retain their shared meshes, UVs, textures and complete glTF material definitions. Material sections remain internal to each selectable building rather than appearing as separate buildings. FBX files use an installed Blender in background mode to convert to the same pipeline; embed textures in the source file. Related files retain source coordinates. Review building groups, then apply: the progress dialog reports each completed object as n / total. Each object is saved before the next begins. Reload the saved scene to see completed objects if a later step is interrupted.

Existing imports keep their original stored geometry. Reimport source files to use the new material-preserving shared-mesh pipeline.

## Floors and roof

Open a building's Floors & roof. Click corners in top view, choose Finish outline, set the height and Add floor. Each new floor starts outline drawing; its previous outline can also be edited. Add roof last, then Save floors & roof. Apartment assignments are optional and collapsed by default.

Floor exports cut source triangles, preserve their UVs and close horizontal cut loops. The editable inward shell defaults to 0.20 metres and supplies solid edges for exterior-only models. It follows the reviewed outline; it does not infer interior room layouts. Review outlines, heights and shell thickness against your model. Existing floor surfaces are kept where detected.

## Select and delete

Click an object in the 3D viewport to open its layer controls. Delete object removes that building, street, asset or layout from the scene. Delete on the keyboard acts on the selected object while the viewport is active.

Delete scene acts on the open scene. A different dropdown choice must first be opened. The scene leaves the saved-scenes list and the viewport clears. Undo delete scene restores it. Source files are retained so this operation cannot break other objects that refer to shared sources.

## Layout

Choose an image and an FBX, GLB or OBJ plane in the separate Layout tab. Set small relief depth, Create surface, and inspect the generated colour, height and normal maps. The shader uses parallax surface detail on the existing lightweight plane. Build & add can create the final surface from generated inputs in one step. Add to the current 3D view to retain the road and other objects, or choose a saved imported scene to persist its layer and open it automatically. X/Y/Z set placement; repeated Add updates the same layer. Image-derived relief is small surface detail, not measured terrain elevation. Inputs are bounded to keep this workflow lightweight.

## Validation status

Automated rework checks cover 255 separately identified buildings sharing one mesh, full source material retention, per-object progress, manual floor/roof definitions and editable thickness, closed horizontal section cuts, object deletion, scene deletion/restoration and generated Layout maps joined to a scene. The existing import, floor, property and exported interaction suites also pass.

The user's saved development was imported through all 455 object steps. Its two shared meshes and all 14 original material definitions were retained. The output was 28.45 MB and the API import completed in approximately 32.81 seconds on this machine. A two-villa FBX conversion also passed.

Full visual acceptance remains pending: the in-app browser lost WebGL and native Chrome automation was stopped because its URL could not be identified reliably. Automated data and geometry checks do not establish visual parity in the final browser.
