# Storey slab junctions

Storey height remains finished floor to finished floor. Floor slabs extend below their floor elevation. When another structural storey stands above, its actual room and balcony slab volumes are removed from the solids below. Lower walls, columns, frames and cladding terminate at the slab underside wherever covered. Uncovered portions keep their full height under setbacks. Top-storey walls retain their full height.

This fixes lower wall caps sharing the same plane as the upper floor, which caused flickering lines and lower partitions showing through an otherwise solid floor. Room floor finishes, opening hosts, dimensions and saved design identities remain intact; no design migration is needed. Interior balcony floors use their actual slab thickness. Geometry is shared between editor, reusable objects, road exports and GLB output.

Validation: 210 distinct checks pass (108 Python, 102 JavaScript). Python discovery reports 112 because four inherited baseline checks run twice. New checks cover stacked rooms, setbacks, different balcony slab thicknesses, columns, material retention, design immutability and browser/export geometry parity. A copied saved building with four lower rooms, three upper rooms, a column and a recessed balcony has zero lower-solid/upper-slab volume overlaps, and exports 1,378 mesh parts. The upper floor and balcony junction were visually verified in the browser with no browser errors.

Screenshots: `screenshots/storey-slab-clean-floor.png` and `screenshots/storey-slab-balcony-junction.png`.

Existing published road objects need **Use as object** again to regenerate their geometry. Existing exported GLBs must be downloaded again.
