# Progressive web export and original material assignments

In 3D → Web export format, **Folder ZIP · progressive loading** is the default.
Extract the whole ZIP and open `road-scene.html`. Keep `ui/` and `objects/`
beside it. The single portable HTML format is still available.

The package contains a small HTML shell, separate CSS/viewer/library scripts,
and gzip-compressed resource records. The viewer starts its UI before loading
mesh patches. Shared geometry, materials, textures and images are decoded once
and reused. Each patch enters the existing scene without resetting the camera.
A progress message shows loading; building floor data and pictures follow the
object patches. Missing files produce a visible incomplete-scene error.

Large packable static meshes are split into patches of at most 60,000 triangles
before compression. Patch batches contain at most 16 mesh objects and aim for
120,000 triangles. Splitting preserves triangle topology, UVs, normals, material
groups and transforms; it does not remove triangles. Skinned animation uses the
single portable HTML option. All fully loaded resources still occupy browser/GPU
memory: progressive loading reduces startup work and temporary data, rather than
promising a particular frame rate or file size for arbitrary models.

Export checks the visible imported building copy IDs, and the viewer checks the
loaded selection count and copy IDs. Copy identity is independent of material
and shared geometry. The viewer uses the source renderer's depth mode, including
its polygon-offset behavior, instead of forcing reversed depth.

In an object's Materials dialog, assign a library material or Plain white, then
choose **Apply to original material**. This explicitly changes every saved object
that uses the same original source file and material slot. Normal assignments
remain independent. Identical names in unrelated source files do not match.

The server stages all derived objects before committing a batch and rolls back
replaced files if committing fails. Derived files retain only the selected
objects' resources, rather than duplicating a complete imported city for every
building. Original source files remain unchanged. Exported materials retain an
opaque original-slot key so the same operation also works in linked HTML scenes.
Older HTML without provenance can only match a shared original material instance.

Validation includes independent ray hits on all 464 synthetic buildings, material
propagation/isolation and a simulated failed batch. Chromium validation used a
464-building scene plus a 2,000,000-triangle textured surface, loading in 46
patches. This fixture is not the user's original layout and its compressed size
is not a forecast for a texture-heavy production scene. Managed Chromium blocks
file URLs in this environment, so browser validation served the extracted folder
over localhost; the package itself uses classic relative scripts for offline use.
