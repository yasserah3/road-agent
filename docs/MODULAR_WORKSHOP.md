# Modular construction, foliage and assets

Dynamic Creation has three category tabs: **Buildings**, **Foliage**, and **Assets**. They share the current design/viewport but show separate tools, part libraries and selection lists. Saved designs are filtered by the categories they contain; a mixed design can appear in more than one tab. Switching tabs does not change saved geometry. New design starts a separate reusable design; Use as object publishes or updates that design in the road system.

## Buildings

Free build starts the wall tool. A transparent emissive blue vertical cursor follows the ground plane. Click the wall start, move to preview the selected kit geometry, then click its endpoint. Any horizontal direction is supported. Height follows the active floor. Choose a floor with the existing level selector; Add floor creates another independent construction level.

Slab uses two opposite corners and creates its own editable slab record. Change its thickness or choose a slab from CITA, CITB, SALA, SALB, VILA or VILB to swap style. Each slab is separate.

Exterior column attaches to a wall. Add produces a solid profile; Subtract cuts that profile through the actual wall mesh. Inner and outer widths and their shifts are independent. Columns follow floor height. Existing Architecture exterior columns have an **Edit edges / Add or subtract** button to enter this editor.

Select a free wall, column or slab, then Edges. Drag a blue handle or select an outline edge and enter X/Z movement. A wall's two handles move its start/end vertical edges. A polygon's handles move individual footprint edges. This edits the construction outline, rather than exposing all triangulation edges of an imported mesh.

## Foliage

The source library contains two palms, three trees, individual fronds/leaf-bearing branches and six grass variants. Place a trunk first. Select Branch crowns, choose a named complete crown, then click the trunk to attach every authored frond/leaf-bearing branch together. Complete trees places the whole plant at once. Grass patches places a 3 × 3 patch of a chosen variant or the supplied mixed arrangement. Single parts remains available for individual adjustments. Changing trunk height moves attached branch anchors with it. Grass is placed in one click.

Choose another preset and part, then Replace selected part to swap a compatible component. Trunks replace trunks, branches replace branches and grass replaces grass. Building walls and slabs similarly support replacements from another building kit.

## Assets

Basketball court, swimming pool and football court are actual meshes with dimensions and placement controls. Courts include markings and hoops/goals; pool includes coping and a water surface. Use as object publishes them. Generate → Assets → choose the created asset → Drop asset on map uses the existing placement tools, so copies, rotation and movement continue to work normally. Foliage-only designs publish to the foliage library.

## Data and export

The floor-owned `workshop` list is part of model v2. It preserves stable entity identities, undo/redo, revisioned saves, source snapshots and road object updates. Old room and block designs retain their previous mesh behavior. Free Build floor meshes are included in HTML floor export, with a plan showing their walls and slab outlines. Apartments/room functions are not inferred from arbitrary kit geometry.

The user-supplied Blender files were opened headlessly with auto execution disabled. Only 120 reusable building parts and 29 reusable foliage parts were converted; presentation scenes and assembled repetitions were excluded. Portable geometry retains UVs and base-color textures. Web textures are resized to at most 1024px. The original archives remain unchanged. Normal/ORM source maps remain in the supplied archives; this first library uses base color and material roughness.

The converter can be run with `python scripts/prepare_modular_library.py --buildings <zip> --foliage <zip> --blender <blender.exe>`. Source Blender files and unpacked packed textures use the ignored build cache. Generated catalog, geometry and web textures are tracked in `road_texture/ui/modular`.

Real subtraction uses `manifold3d==3.3.2`, included in application requirements. An invalid/open wall solid fails explicitly. Modular geometry is limited to two million triangles per design; source part meshes load on demand and converted asset definitions are cached.

Validation covers tapered add/subtract profiles, edge isolation, real kit CSG volume reduction, save/reload, textured object publishing, floor assets, foliage attachment, courts/pools, invalid references, legacy building behavior and browser interaction with the category tabs.

On Windows with Python 3.14, if pip builds the geometry kernel from source, set `$env:CMAKE_ARGS="-DMANIFOLD_PAR=OFF"` before installing requirements to avoid the optional TBB dependency. The local Python 3.14 installation was built and verified this way.
