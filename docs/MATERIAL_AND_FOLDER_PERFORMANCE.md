# Material edits and folder-cache behavior

Tiling and PBR value changes preview on the already loaded material. For imported objects, **Save changes** writes a small per-object settings document rather than rebuilding or downloading the full mesh. A pending marker causes the derived GLB to be rebuilt when a later server model/export request needs it. The browser scene updates immediately; HTML export is needed to save a new portable export, not to see the change in 3D. Replacing images still requires image processing and derived-asset work.

The material preview reuses loaded scene geometry where available. Its cleanup leaves shared scene geometry and textures intact. The main renderer pauses while a separate material-preview canvas is open. Hidden-tab rendering and folder patch loading pause; frame clocks reset when the tab returns.

Folder exports now have **Enable folder cache** in the footer. Choose the export's folder once and allow write access. The files are `.road-agent-cache-0.bin` and `.road-agent-cache-1.bin`. Directory permissions may need renewing according to browser policy.

This is a bounded cache of small decoded resource records, up to a conservative 32 MiB working budget. Large image records and the initial scene are excluded. This avoids reloading many small JS resource files on a later open. It does not preserve GPU memory, shader programs or the complete texture-heavy scene. Large textures and GPU uploads still load. The footer reports cached record count and size rather than claiming the entire scene is cached. Existing exports need the folder-loader upgrade or re-export to receive this feature.
