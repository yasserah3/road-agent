# Smooth floor reveals in exported HTML

Selecting a building still focuses its hero view first. Selecting a floor then runs a coordinated 1.65-second transition: the visible geometry above the selected storey lifts by 90% of that storey's height and fades away while the camera moves to the floor's hero angle. Fade starts after the initial lift. The camera position, look target and side-panel framing use the same quintic ease with zero velocity and acceleration at both endpoints.

Changing floors starts from the current orbit position. Moving downward lifts only storeys that are currently visible; moving upward fades the newly exposed storeys into place. Orbit and zoom become available again when the transition finishes. Temporary meshes share the model geometry and textures and own only cloned materials. Their clipping boundaries move with them, avoiding the appearance of the lifted geometry being sliced away in place. Closing or changing buildings cancels the active transition and disposes its temporary materials.

Reduced-motion preferences skip the animation. Existing exported HTML files need regeneration; their embedded viewer code does not update automatically.

Validation: camera interpolation and cancellation, shared clipping/lift transforms, material ownership, integrated three-storey selection, downward/upward changes and cancellation/restoration. Existing export, floor, unit, selection and navigation checks also pass.
