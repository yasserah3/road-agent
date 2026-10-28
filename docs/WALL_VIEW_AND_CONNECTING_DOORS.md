# Wall views and connecting-door positioning

Walls starts in Top view for drawing. Use **Free view** in Draw interior walls to orbit while keeping the drawing tool active. Drag empty space to orbit; drag on the active floor or a wall to draw. **Top view** returns to the plan. Finish drawing or Escape restores the camera and storey visibility from before the tool began.

Select a shared wall in Rooms on this storey and click **Add connecting door**. This now arms placement without creating a door automatically. The chosen wall is highlighted in blue. Click its surface or top edge where the door centre should be. The preview turns green when valid; red explains corner clearance, overlap or other conflicts. Escape cancels without adding an opening.

To move an existing door or window:

- Drag its visible frame, glass or door leaf along its host wall in Select mode. The initial grab point is preserved to prevent jumping.
- Select it in Doors & windows, click **Move opening**, then click a new position on its highlighted wall.
- Edit **Distance from wall start (m)** for a precise value, or Host wall to reassign it.

Invalid moves leave the saved design unchanged. Moving preserves opening identity, dimensions, facing, material references and host; undo/redo restores positions. Ctrl/Alt allows finer positioning.

## Validation

210 distinct checks pass: 108 Python and 102 JavaScript. Python discovery reports 112 tests because four inherited baseline checks run twice. New checks cover cursor projection in four directions, non-centred grabs, position history and collision rejection.

Browser verification in an isolated workspace: Walls Top/Free toggling, empty-space orbit, restored original camera on Finish, explicit shared-wall placement at 1.1 m, Move opening to 0.3 m, direct door-leaf drag from 1.1 m to 0.6 m, and undo/redo. No browser errors occurred.

Screenshots: `screenshots/walls-free-view.png`, `screenshots/connecting-door-position.png`.
