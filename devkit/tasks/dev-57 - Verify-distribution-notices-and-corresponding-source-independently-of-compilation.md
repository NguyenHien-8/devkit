---
id: DEV-57
title: >-
  Verify distribution notices and corresponding source independently of
  compilation
status: Done
assignee:
  - '@codex'
created_date: '2027-01-01T09:27:41Z'
updated_date: '2027-01-01T10:11:30Z'
field_updated_at:
  status: '2027-01-01T10:11:30.431Z'
  content: '2027-01-01T10:11:30.431Z'
labels: []
dependencies: []
ordinal: 759000
workflow_history:
  - at: '2027-01-01T09:27:44Z'
    status: In Progress
  - at: '2027-01-01T10:11:30Z'
    from: In Progress
    status: Done
    checked: {ac: [1, 2, 3], dod: [1, 2, 3, 4]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
After DEV-56 audit retained rights, installed and locked dependencies, scanner and runtime provenance. Keep AGPL-3.0 metadata and a single archive. Qualify distribution outputs separately from normal builds and runtime, reject incomplete evidence, document unresolved rights.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Document approved AGPL-3.0 product scope and verified third-party inventory, including blockers
- [x] #2 Distribute notices and source information through release, Pages, Nix and package preparation without coupling compilation to notice files
- [x] #3 Reject incomplete distribution inputs and artifacts and verify unaffected builds and runtime
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 Verify acceptance criteria and applicable gates under docs/development/rules/verification.md
- [x] #2 Record evidence, limitations and required review outcomes on the Task and reconcile any active checkpoint
- [x] #3 Assess the changelog and inspect the scoped diff
- [x] #4 Assess dogfooding findings under docs/development/rules/verification.md#dogfooding-and-continuous-improvement
<!-- DOD:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
PASS Windows x64, parent 44a55e92 (only an agent skill added since DEV-56). Reviewed 450 external package versions from both Bun locks: 373 installed, 20 additional integrity-checked target packages, 57 classified by runtime, tooling or non-target platform rather than independently unpacked. Checked inherited MIT notices against reference blobs, 26 scanner manifests, 12 locked NuGet packages, 183 locked Rust dependencies, Dart and Go licenses, fonts and native inputs. AGPL-3.0 is the final approved DevKit product license. No third-party relicensing.

PASS bun run check (1,629 files, no warnings or errors), bun run check:types, actionlint 1.7.12, bun run test:tooling (26), tests/unit/build-inputs.test.ts (4), explicit node --test scripts/release/tests/distribution.cjs (3). Windows x64 bun run build in checkout and in a temporary copy omitting 439 notice files including project and Engine licenses. Compiled smoke and TypeScript scanner build passed in the isolated tree. Pages export, verified reviewer and comparison layout, rejection of stale notices, TypeScript tarball and existing C# host/runtime fixture extraction passed. Verified 112 distribution input hashes against Git index. No product runtime or Groma sync changes.

Independent review found incomplete scanner inventory checks and missing Nix and Swift pins. Fixed both with negative regressions. C# packaging initially rejected an equivalent parsed manifest due to a null-prototype digest map. Converted it to a plain object before comparison and verified both tarballs. No earlier Codex checkpoint was available. Saved a completion checkpoint after reconciling logs. Changelog and scoped diff reviewed.

NOT_RUN actual Nix build, other target builds, fresh C# compilation, all scanner host combinations, remote Pages and signed publication. BLOCKED redistribution signoff until exact target runtime rights, source availability and JavaScriptCore and TinyCC relinking obligations are confirmed. Check build-only plugin grants before any redistribution. Mechanical checks cannot certify legal rights. No release authorized or made.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Consolidated third-party texts, retained AGPL-3.0 metadata and separated distribution verification from compilation and runtime. Releases bind the notice digest to a reviewed revision. Pages, Nix and scanner packages carry source-linked materials. See Notes for actual local evidence and unresolved distribution obligations.
<!-- SECTION:FINAL_SUMMARY:END -->
