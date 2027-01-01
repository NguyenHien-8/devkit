# Code and maintainability

Make the entry point, responsible module and outcome discoverable to a new contributor.
Follow [source conventions](../standards.md#source-and-tooling). Prefer the smallest
complete change that removes the verified cause. Keep unrelated cleanup and formatting
out of the diff. Measure simplicity by what a maintainer must understand and maintain.

- Reuse an existing domain operation, native tool or engine where its contract fits.
  Add an abstraction only when a demonstrated need outweighs the new indirection.
- Name operations for observable effects. Keep validation, defaults and error semantics together.
  Prefer narrow inputs, explicit results and local helpers. Export only contracts a caller needs.
- Narrow untrusted values at boundaries. Model absent, invalid and unavailable states deliberately.
  Do not silence type errors with unchecked assertions or discard failures in empty catches.
- Remove state, indirection and dead paths made obsolete by this change. Preserve differences
  in policy even where implementations look similar. Comment on invariants and tradeoffs.
- Before adding a dependency check the existing implementation and platform APIs. Explain the
  missing capability, licensing, runtime cost and packaging impact. Update affected manifests,
  locks and distribution inputs together. Keep build tools outside runtime imports.
- Match existing UI controls, theme tokens and interaction patterns. Prefer one self-explanatory
  label. Add supporting copy only when requested or needed to prevent misunderstanding or error.
