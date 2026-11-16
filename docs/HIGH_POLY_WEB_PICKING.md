# High-poly HTML navigation and object identity

Standalone exports now embed the existing three-mesh-bvh library, its license,
and a spatial-index setup module. Triangle meshes with at least 1,000 vertices
receive an indirect BVH once after loading. Indirect indexing retains the original
triangle/material ordering and coordinates. Shared geometries build one index.
Skinned, morphing, instanced and unsupported geometries keep normal raycasting.
The index is rebuilt when a linked project replaces the scene.

Building picking and cursor-based orbit/zoom request the nearest hit per mesh.
This avoids scanning every triangle and allocating every intersected face for
these interactions. It does not reduce the polygon count or claim a particular
rendering frame rate. Older HTML libraries without this optional module still
load using their existing picking path.

Selection indexing distinguishes explicit copy IDs when multiple copies share a
source ID. Pieces with the same copy identity remain grouped. Export records its
selectable-object count and compares it with visible building layers in an open
imported scene. If fewer identities reach export, the operation reports the
mismatch rather than silently writing a one-building file. The completed-export
message includes the selectable count.

Verification:

- A 2,000,000-triangle plane returned the same nearest hit before/after indexing:
  approximately 140 ms for the original raycast versus 0.04 ms with BVH, after a
  one-time 0.93 s index build on the test machine. These are ray-query timings.
- Regression coverage verifies unchanged triangle indices and 464 distinct
  exported copies sharing a source ID.
- Chromium opened a 456-building standalone fixture with no external HTTP
  requests and no page errors.
- Full JavaScript suite: `node --test tests/*.test.mjs`.

Diagnosing a particular file's rendering FPS, size breakdown, or lost identity
requires that file or a representative export. A building's visible mesh count
does not by itself establish its exported selection metadata or rendering cost.
