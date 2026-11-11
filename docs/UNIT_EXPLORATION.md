# Buildings, floors and apartments in web exports

Select a building to fly to its hero view. Select a floor to fade away the upper storeys and roof, then orbit or zoom around the revealed floor. Click a unit in the 3D view or its button to see its own plan, room count, availability and gallery. Explore unit enters a fixed-eye-height first-person view: WASD or arrows move, drag looks around, Shift moves faster, and Escape returns to floor orbit. A floor with one unit enters directly when that unit is selected.

## Authoring in Dynamic creation

Start a new building and choose the apartment-building preset: three storeys with two separate two-room units on each storey. Open **Building & units · galleries**. Add units, choose their storey, assign rooms, enter their numbers and availability, and upload their plan image and multiple gallery renders. Each room can belong to only one unit on that floor. Save, update/publish the object, update the road scene and export HTML with building floors included.

Gallery uploads accept PNG, JPEG and WebP, up to 20 images per unit and 5 MB per image. These are uploaded rendered images; the exporter does not invent furniture or automatically render marketing images. Image data is embedded once in the HTML for offline use. Without an uploaded plan, structured buildings use a plan generated from the assigned rooms. Without unit records, each floor defaults to one unit containing all its rooms.

## Imported objects

Use the source object's building properties (or selected-copy properties) in the road system. Declare each unit's floor number, floor elevation and height, source-local X/Z rectangle, room count, availability, plan and gallery. Units on the same floor must use the same elevation/height and must not overlap. These fields describe existing model geometry: they do not infer apartment layouts from a facade or create interiors. Imported floor views slice the actual mesh; first-person entry requires actual floor geometry and walking checks the imported walls. Update the scene before exporting changed properties.

Walking stays on the selected floor within the selected unit. Structured rooms respect walls, doors and stair openings; imported boundaries use declared rectangles plus mesh checks. This version does not climb stairs or connect tours across floors. The apartment preset is a starting example; custom modular presets can be added later.
