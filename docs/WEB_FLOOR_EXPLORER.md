# Building floors in exported web scenes

New HTML exports can include the structured floors of Dynamic creation buildings.
Select a building in the exported scene, choose **Explore floors**, and select
Ground floor, First floor, or another modeled storey.

Choose **Floor to explore** in the building information panel, then press
**Explore building floors**. The road camera moves smoothly from its current
position to an overhead view of the selected building floor. The isolated floor
then fades into the explorer in Top 3D view. **Back to scene**, the close button,
or Escape restores the previous road camera with a return animation. During
entry, the same Explore button becomes **Cancel floor transition**; Escape also
cancels. Reduced-motion preferences skip camera movement and the reveal fade.
Switching floors within Top 3D view also animates the floor camera. The existing
plan, perspective and rendered image tabs remain available.

Clicking a building in the road scene also frames that building and sets it as
the orbit center. Orbit remains available immediately; **Free camera** enables
walking with WASD and Q/E. Selecting a search result follows the same focus path.

Each floor has five views:

- **Floor plan:** room names, usable areas, wall and opening positions, columns
  and stair openings. Download as SVG.
- **3D view:** an isolated, interactive floor with its actual walls, openings,
  room finishes and architecture. Drag to orbit and scroll to zoom.
- **Top 3D view:** an orthographic view with pan and zoom.
- **3D image:** a fixed perspective render, downloadable as PNG.
- **Top 3D image:** a fixed overhead render, downloadable as PNG.

The fixed images are rendered at 1024 × 768 when requested and cached during
the viewer session. Models, textures and plans are embedded in the HTML, so
these views and downloads work without the editor or a backend. Images use
studio lighting; they do not reproduce the road scene's HDRI or baked lighting.
The interactive views can also download their current camera view as PNG.

## Preparing a scene

1. Create rooms and storeys in Dynamic creation, then publish/update the building
   object in the road scene.
2. Generate or update the 3D view.
3. Leave **Include building floors and plans** checked and export a new HTML.
4. Open the HTML, select a supported building and choose **Explore floors**.

Restart the app after installing this backend update and refresh the editor.
Existing exported HTML files do not update automatically. Uncheck the floor
option for a smaller export. Copies of one building share embedded floor assets
and textures; each copy's scale is applied to its views, areas and dimensions.

## Data and limits

Floor data comes from the published building snapshot. Unpublished edits do not
silently alter an already published object's floors. An outdated 3D scene is
rejected with an update instruction if the object was republished. Older objects
can use their matching source revision; republish when that source is missing
or has changed. Floor assets are cached under the object directory by revision.

Roofs, other storeys and global site features are excluded from each isolated
floor. Per-storey stairs, columns, balconies and cladding retain their generated
geometry. The 2D plan is a schematic navigation view, not a construction drawing.
Legacy storeys without rooms show their footprint rather than inferred rooms.

Imported GLB/OBJ/FBX models do not yet have structured floor assignments. The
viewer explains that floor data is unavailable; it does not guess floors from
the mesh. Adding imported-model floor mapping is a separate future update.

## Validation

- Floor API suite: 11 checks covering published snapshots, revision changes,
  isolated GLB geometry, room plans, roof exclusion and stair openings.
- Floor JavaScript suite: 8 checks covering plans, scaling, offline texture
  restoration, asset sharing, availability, camera interpolation/cancellation,
  reduced-motion timing and viewer bootstrap.
- Existing building API suite: 34 checks passed; existing export, selection,
  information, search and navigation JavaScript suites: 35 checks passed.
- Browser: exported two copies of a two-storey building from a disposable app
  workspace. Opened the 7.1 MB self-contained HTML, switched floors and modes,
  checked materials and downloaded the SVG plan plus both 1024 × 768 PNG renders.
  Test assets and screenshots are under ignored `.dev-workspace/web-export/`.
- Animation browser check: selected First floor before exploring, verified the
  isolated overhead view, switched to Ground floor, returned with Back to scene,
  and cancelled entry before the explorer opened. Navigation is locked during
  entry/return and restored afterward. Demo: `animated-floors.html`.

The user's training and live scene were not modified. Tests used a separate
app on port 8775; the standalone demo is served on port 8771.

## Floor side panel

Selecting a floor in the building information panel now immediately starts floor exploration. The isolated floor occupies the main viewport and a right side panel shows its name, elevation, height, room count, labeled 2D floor plan, top rendered image and perspective rendered image together. Switching image or plan tabs does not hide the interactive 3D floor. Back to building restores the road view. On narrow screens, the panel sits below the viewport. This replaces the modal explorer. Chrome verification confirmed the isolated floor, SVG plan and both images render together.

## Floor selection, slicing and lifting

The latest flow replaces immediate isolation. Building selection has no blue emissive fill. Click a storey's facade to select its height band, or use Selected floor in the left panel. A white bounds outline indicates the floor. The building stays intact while its labeled floor plan, rendered images and interactive scene preview load. Press Explore floor to replace this copy with its structured floor geometry, hide storeys above the chosen one, lift it by 1.25 times its storey height, then move the main camera overhead. Lower floors remain in place. The separate left scene preview follows the same scene with independent orbit/zoom; focus it for WASD and Q/E movement. Back to building restores the original copy, camera and mode. SVG and PNG downloads remain available.

Freshly published building objects and new road exports carry the source pivot and copy pose for precise placement. Earlier exports fall back to their copy transform and modeled floor bounds; republish/re-export for the exact pivot. Imported buildings without structured floors remain unsupported. This replaces the former floor modal/isolated studio viewport; the studio lighting is used only for thumbnail images.

Validation for this revision: syntax and floor/API/export/navigation/selection/search suites. Browser automation stopped because it could not establish the active Chrome URL confidently; the new slice/lift and interactive preview have not yet received visual verification.

## Minimal plan panel and locked exploration

The selected floor is marked by a luminous white fascia along its actual wall runs, including stepped footprints, rather than a bounding box. Before exploration the left panel contains the floor selector, plan and exploration/return controls only. Static perspective/top image sections have been removed from this flow. After Explore floor, the main camera stays locked overhead: main-canvas orbit, wheel zoom, walking, Free camera and Reset view are blocked until returning or choosing another floor. The interactive preview appears only after exploration and renders a separate scene containing only the selected floor, with independent orbit, zoom and focused keyboard movement. It never renders the road scene or lower storeys. SVG plan download remains available.

Chrome verification for the minimal-panel revision confirmed overhead exploration and a preview containing only the chosen floor. Main interaction is suppressed while explored, with a horizontal camera offset reserving room for the left panel. The floor preview uses independent studio lighting.

## Rendered apartment plan and hover presentation

The latest panel uses transparent glossy glass with a specular gradient, border reflections, blur and saturation. Its apartment plan is an 800 x 800 orthographic rendered cutaway of the actual floor, with transparent background, wall tops and modeled material finishes. Download saves this visible PNG. It does not invent furniture or rooms absent from the model; the schematic SVG helper remains available to integrations.

Selected floors use an amber emissive geometry overlay and bright edge lines following their actual shape, replacing the narrow facade stripe. Before selection, hovering a supported building highlights its floor height band with a clipped amber overlay. The cursor becomes a dot with a leader and a glass label containing only the one-based floor number and room count. Pointer exit/drag clears the hover state. Raycasts are throttled, overlays are excluded from picking, and clipping affects only the temporary hover materials.

Automated floor/export/navigation/search validation passed. Visual verification for this glossy/hover revision is pending: Windows browser control stopped because the active Chrome URL could not be confidently determined. Preview: floor-hover.html (floor-focus.html and lifted-floors.html also refreshed).

## Building-first navigation

Hovering a building now highlights the entire copy in blue, with no floor label. Clicking it starts a cancellable 1.4-second camera move to a three-quarter hero angle. The first click does not load/select a floor. Floor controls stay disabled until the matching building-focused event arrives; subsequent facade clicks and floor choices are accepted only for that selected building. Hovering another building still shows its whole-building blue highlight, rather than its floors. Floor amber highlights, dot/leader labels, rendered plan and exploration remain the second stage. Deselecting or changing buildings clears floor readiness; stale camera completions cannot unlock the wrong building. Reduced-motion preferences skip the camera animation.

Building-first validation: 41 JavaScript checks passed, including an integration test for asynchronous hero completion, repeated clicks during flight, second-click floor readiness and stale completion after clearing. Chrome loaded the preview, but screen-state capture timed out twice; visual verification of this latest revision is pending.
