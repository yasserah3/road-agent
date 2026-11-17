# HDRI reflection probes

In **3D**, open **Reflection probes...**. Add a probe, select one of the built-in or imported HDRIs, and apply. Use **Place / move on scene**, close the dialog, and click a surface. The position fields provide precise X/Y/Z adjustment. Radius is measured in metres. Strength and HDRI rotation can be adjusted independently of the scene sky.

The layer dialog lists all probes. Select a layer to edit, frame or delete it. **Show this wireframe** and the global wireframe checkbox affect editor helpers only. **Reflection enabled** controls the actual reflection. Up to four probes are supported per scene. Overlapping probes blend by their spherical influence, fading over the outer 20% of the radius. The shader evaluates influence per surface pixel, including on large meshes and instanced meshes.

The selected HDRI provides the environment reflection; this mode does not capture nearby scene geometry and does not implement a planar mirror. Reflective standard/physical materials respond according to their existing roughness and metalness. The scene sky and sun remain independent.

Probe settings and downsampled 512-pixel HDRI reflection sources are included in single-file and folder HTML exports. Images are shared by probes selecting the same HDRI. Exported viewers contain effects only, with no sphere meshes, placement tools or layer dialog. Linked HTML scene updates retain the probe state. Browser storage retains placements per scene; HDRI sources are reloaded from the app catalog when reopening the editor. Export the scene to preserve a portable copy.

Local probes use cached PMREM environments. Moving/resizing a probe changes uniforms without capturing six scene views or rebuilding the environment on every frame. The interactive renderer and HTML viewer support the effect; the separate path-traced photo renderer does not evaluate this custom WebGL shader.
