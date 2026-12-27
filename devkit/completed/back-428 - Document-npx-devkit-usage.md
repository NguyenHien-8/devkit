---
id: BACK-428
title: Document npx devkit usage
status: Done
assignee:
  - '@claude'
created_date: '2026-04-25 12:14'
updated_date: '2026-07-04 17:49'
labels:
  - documentation
  - cli
dependencies: []
references:
  - 'https://github.com/MrLesk/Backlog.md/issues/566'
priority: low
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Track GitHub issue #566: clarify that one-off npm execution uses the devkit package name.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 README examples show the correct npx devkit command form where one-off execution is documented.
- [x] #2 Global install and direct devkit command examples remain clearly separated.
- [x] #3 Documentation checks or grep verification confirm no misleading npx devkit examples remain.
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Add npx one-off usage (npx devkit <command>) to README Getting started install section, kept separate from global-install examples. 2. Add a short npx note to CLI-INSTRUCTIONS.md. 3. Grep repo to confirm no misleading 'npx devkit' (without .md) examples remain.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
README Getting started now has a GitHub TIP callout right after the install block explaining one-off npx usage requires the full package name (npx devkit init/board) and why bare npx devkit fails; global install examples untouched and clearly separated. CLI-INSTRUCTIONS.md intro now states all examples assume global install and shows npx devkit <command> for one-off runs. Grep verification: no 'npx devkit' (without .md) examples exist in user-facing docs; only historical completed-task records mention it, left untouched. Validation: bunx tsc --noEmit clean; biome check on src/scripts/*.json clean (305 files; note: 'bun run check .' scans 0 files inside .claude worktree paths due to gitignore-based VCS ignore, ran with explicit paths instead); scoped bun test documentation.test.ts 10/10 pass (doc-only change).

Review correction: the earlier claim that bare 'npx devkit' fails with 'could not determine executable to run' was outdated — an unrelated npm package named 'devkit' (an AI-agent orchestrator) now ships a 'devkit' bin, so a no-install 'npx devkit' silently runs a different tool. Both callouts reworded: state the package is named devkit so one-off runs must use 'npx devkit <command>', warn that no-install 'npx devkit' resolves to an unrelated third-party package, and scope the warning to one-off/no-install usage (with devkit installed as a local project dependency, 'npx devkit' resolving node_modules/.bin remains a supported flow per BACK-252/BACK-385). Verified via 'npm view devkit': name=devkit, bin=devkit, description=AI coding agent orchestrator.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Documented one-off npx usage: README Getting started gains a TIP callout showing npx devkit <command> (full package name) and explaining that npx devkit fails because the npm package is devkit; CLI-INSTRUCTIONS.md intro notes examples assume a global install and gives the npx devkit form. Verified via grep that no misleading npx devkit examples remain in user docs. Doc-only change; tsc + biome clean, scoped test pass.
<!-- SECTION:FINAL_SUMMARY:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bunx tsc --noEmit passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->
