---
id: DEV-58
title: Provide pinned relinking materials and qualify platform distributions
status: Done
assignee:
  - '@codex'
created_date: '2027-01-01T10:30:36Z'
updated_date: '2027-01-01T10:54:07Z'
field_updated_at:
  status: '2027-01-01T10:54:07.028Z'
  content: '2027-01-01T10:54:07.028Z'
labels: []
dependencies: []
ordinal: 760000
workflow_history:
  - at: '2027-01-01T10:30:37Z'
    status: In Progress
  - at: '2027-01-01T10:54:07Z'
    from: In Progress
    status: Done
    checked: {ac: [1, 2, 3], dod: [1, 2, 3, 4]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Follow up DEV-57 on Bun-linked JavaScriptCore and TinyCC redistribution and actual Nix and multi-platform qualification. Preserve license-independent compilation and existing product rights. No release.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Identify and verify matching source and relinking materials for the pinned libraries and make them available with distribution without changing compilation
- [x] #2 Qualify Nix and six standalone targets with failure paths, distinguish native and cross builds, preserve existing checks and record blockers
- [x] #3 Document obligations and reproducible evidence with independent review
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
Follow-up to DEV-57 on 5e15b52b. Bun 1.5.0 at 9749a871ac9f4fec0bc51eea60116890314e5e37 pins WebKit 98ba5155977261a0fdb17431816ab17b7fff031b and TinyCC 05f0fafaa3be31e31d7b4b5c17dc60f62c991171. Use the source and equivalent download routes in Library GPL 2 §6(a,c) and Lesser GPL 2.1 §6(a,d), retaining file-specific terms. WebKit codeload returned 422. Git sparse checkout of Source, Tools, Configurations, WebKitLibraries and the root gave 82,609 entries. Independent checkout and extracted source had the same NAR hash. Repeated archive builds reproduced 528,029,776 bytes, SHA-256 d9ad2047254dee0d4d908dbccdc4d4da6270f085e11dd982384d3ec82886faa1. Independent review identified a missing digest check for direct Nix users. Added a mandatory sha256sum check in the derivation. Positive build printed OK. Node verifier rejected missing and incomplete companions.

PASS Linux x64 Docker Nix 2.36.1 fixture from the staged source, self.rev notice comparison, package build, install smoke, QEMU CPU control, version and help, development tools, nix develop, optional relink output and direct CLI bundle invocation. Windows line endings in the initial archived flake broke the shell phase. Fixed .nix checkout attributes. Nix evaluated all three supported systems. Bun release-local --configure-only with LLVM 23.1.3 and pinned Rust nightly selected webkit:local and local:tinycc. Inspected 1118 JavaScriptCore and 10 TinyCC compile entries. The unpacked source has no Git history so local configuration reports revision unknown.

PASS six cross builds using runtime digests from prepare-bun-runtime and native dependencies verified against bun.lock in a temporary checkout. Checked target executable headers and embedded revision, simulated the eight payload checksums. Compiled smoke PASS Windows x64, Linux x64 and emulated Linux arm64 (x64 test driver, ARM executable). The original HTML probe expired while waiting for the Architecture endpoint (1080 ms). Read the body immediately. Under CPU contention one emulated export timed out, final ARM export passed in 46099 ms. No assertion or deadline changed. PASS actionlint, Biome, type checks, 26 tooling tests, 4 build-input and 4 distribution tests. Reran the 14 affected distribution and workflow cases after matrix changes. Changelog, hooks and scoped diff assessed.

NOT_RUN native macOS, Windows ARM64, native ARM Linux, Nix builds outside Linux x64, signing and publication. No macOS or Windows ARM host available. The existing native release matrix now gates runtime revisions and verifies Nix on each supported runner. No full recompilation of Bun or legal certification claimed. Rebuild and rights review remain release responsibilities.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Added verified runtime relinking sources to release and Nix distribution, checked embedded Bun revision, qualified the available hosts and fixed a response-body race found under ARM emulation. See Task Notes for cross-build and release limitations.
<!-- SECTION:FINAL_SUMMARY:END -->
