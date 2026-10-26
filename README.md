# Road Agent

Road Texture Agent source snapshot and research for extending its Dynamic creation building editor.

## Repository contents

- [`road_texture/`](road_texture/) — source and bundled assets supplied in `road_texture_github.zip`.
- [`ROAD_PROJECT_ANALYSIS.md`](ROAD_PROJECT_ANALYSIS.md) — architecture review, missing files, verification results, and proposed development path.
- [`PROJECT_IMPORT_MANIFEST.json`](PROJECT_IMPORT_MANIFEST.json) — archive fingerprint, imported file hashes, and excluded cache inventory.
- [`PROJECT_VALIDATION.json`](PROJECT_VALIDATION.json) — checks performed on this snapshot.
- [`HAUSTOOLS_ANALYSIS_AND_HANDOFF.md`](HAUSTOOLS_ANALYSIS_AND_HANDOFF.md) — detailed reference-tool study.
- [`HAUSTOOLS_SOURCES.md`](HAUSTOOLS_SOURCES.md) — reference sources and research limits.

## Snapshot status

**This upload is not a complete runnable application.** It contains 27 Python source files, seven application JavaScript modules, a historical `app.js` backup, third-party JavaScript libraries, scanned materials, skies, and denoiser weights. It does not contain `server.py`, the HTML/CSS application shell, the active `ui/app.js`, or several required Python sources.

The included update notes describe files intended to be merged into an existing installation. Do not use `update.bat` as a setup procedure for this standalone snapshot: the script expects a complete build and uses mirror-copy operations.

The original supplied code has been preserved. This import adds documentation and provenance; it does not implement hausTools-style features or silently reconstruct missing application files.

The complete original project is required before application startup and end-to-end behavior can be verified. See the analysis for the exact gaps.

## Existing technical direction

The available code uses a Python processing backend and a Three.js browser interface. The Dynamic creation editor currently builds rectangular solid levels, then sends a building into the existing object-placement workflow. A future modular building tool can build on that integration while introducing a richer design model and geometry builders.

Third-party licenses and asset attribution files remain beside the supplied libraries and assets. No new license has been assigned to the user's application code.
