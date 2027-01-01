# Distribution notices

DevKit and its scanner packages use the [root license](../../LICENSE). Retain
third-party terms and copyright notices when redistributing bundled assets.

- LICENSE-Backlog.md and LICENSE-groma.md preserve upstream attribution.
- fonts/ contains the Geist and DejaVu notices. Keep the Geist license comment
  in [source.css](../../src/app/web/styles/source.css) synchronized with OFL.txt.
- scanners/<id>/ holds tracked parser and worker notices. Scanner packaging
  copies these or combines them with texts from installed SDKs and dependencies.
  Keep the package filenames and legal directories intact.

Run `bun run build` for local use. Missing notices produce a warning.
Do not redistribute an incomplete build or its exports.
Use `bun scripts/build/build.ts --distribution` for distributable binaries.
CI, release and Nix require all four core notices. Browser and Architecture exports embed the
texts in the exported HTML. Pages verifies them before exporting.
Scanner package builders require their own notice inputs at package assembly.
The installed binary and packages need no checkout to locate these files.
