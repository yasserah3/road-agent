# Buildings, floors and apartments in web exports

Select a building to fly to its hero view. Select a floor to fade away the upper storeys and roof, then orbit or zoom around the revealed floor. Click a unit in the 3D view or its button to see its own plan, room count, availability and gallery. Explore unit enters a fixed-eye-height first-person view: WASD or arrows move, drag looks around, Shift moves faster, and Escape returns to floor orbit. A floor with one unit enters directly when that unit is selected.

## Authoring in Dynamic creation

Start a new building and choose the apartment-building preset: three storeys with two separate two-room units on each storey. Open **Building & units · galleries**. Add units, choose their storey, assign rooms, enter their numbers and availability, and upload their plan image and multiple gallery renders. Each room can belong to only one unit on that floor. Save, update/publish the object, update the road scene and export HTML with building floors included.

Gallery uploads accept PNG, JPEG and WebP, up to 20 images per unit and 5 MB per image. These are uploaded rendered images; the exporter does not invent furniture or automatically render marketing images. Image data is embedded once in the HTML for offline use. Without an uploaded plan, structured buildings use a plan generated from the assigned rooms. Without unit records, each floor defaults to one unit containing all its rooms.

## Imported objects

Use the source object's building properties (or selected-copy properties) in the road system. Declare each unit's floor number, floor elevation and height, source-local X/Z rectangle, room count, availability, plan and gallery. Units on the same floor must use the same elevation/height and must not overlap. These fields describe existing model geometry: they do not infer apartment layouts from a facade or create interiors. Imported floor views slice the actual mesh; first-person entry requires actual floor geometry and walking checks the imported walls. Update the scene before exporting changed properties.

Walking stays on the selected floor within the selected unit. Structured rooms respect walls, doors and stair openings; imported boundaries use declared rectangles plus mesh checks. This version does not climb stairs or connect tours across floors. The apartment preset is a starting example; custom modular presets can be added later.

## Visual imported-building setup

In Generate → Objects → Building properties, choose **Imported Building Setup · floors & units**. The setup analyzes normalized source geometry and suggests floors from broad horizontal surfaces and named Floor/Level groups. New GLB/OBJ imports preserve parent group names as well as mesh names. Names such as `Floor_2/Unit_201/...` can provide named-unit suggestions. Existing imports with flattened names still support surface analysis and manual drawing; reimport the original model to retain hierarchy labels.

Review every floor's elevation and height. Use **Update floor values**, add missing floors or delete unwanted suggestions. Heights describe the visible occupied band; the suggested cut ends below the next slab or roof so the ceiling does not cover the plan. Detection is approximate: terraces, podiums and furniture can produce extra levels, and an exterior-only facade may yield only a manual fallback. Changes remain in a draft until Apply, then Save properties.

Use Top / draw view to click apartment corners, then Finish polygon. Concave polygons are supported; select a unit and drag its white corner handles to adjust it. Same-floor overlaps, crossed boundaries and out-of-footprint coordinates are rejected. Floors can share the same unit outline without conflict. Floors can be applied and saved without defining apartments. Unassigned imported floors remain selectable in HTML, with no invented units or availability. Select meshes and Shift-click parts to propose a convex footprint from their vertices; redraw it when the actual apartment is concave. Named-unit suggestions are optional, omit conflicting hints, and always need review.

3D preview / orbit shows the actual clipped model. Save the setup to the parent property form, assign room counts, availability, plan images and galleries, then Save properties. Update the road 3D scene and export a new HTML with floors included. Polygon boundaries carry through to unit plans, selection and walking limits. The tool does not create missing slabs, interior walls, room names or apartment ownership. Configure shared imported source floor bands before using per-copy metadata overrides; copies use the source's exported floor geometry.

## Floors missing from an exported imported building

Detected levels are suggestions until **Apply floors & units to properties**, then **Save properties**. The object properties now store a separate `floors` list, so apartments are optional. Update the 3D scene after saving and export a fresh HTML with building floors included. An old HTML file remains an unchanged snapshot. The exporter now checks imported objects as well as structured buildings and explains missing saved levels or rejects a stale scene that lacks the required floor transforms.

Floors without units show their actual slab outlines and an explicit unassigned-apartments message. They support floor cutaway, orbit and zoom; apartment plans, availability and first-person unit tours become available when units are authored. Older units-only objects remain supported.
