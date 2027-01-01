---
name: devkit-release
description: Use for DevKit release readiness or explicitly authorized preparation of a specific version.
---

# DevKit · Release

**Inputs** — Approved target if any, reviewed revision, release scope and available platform evidence.

1. Compare root version, engine package, lock, major changelog and proposed tag. Flag drift and missing authorization.
2. Inspect the publishing steps, distribution notices, corresponding source and signing requirements. Preview notes using the documented command for the target when allowed.
3. Check that evidence for binaries, scanner assets and release notes belongs to the same reviewed revision. List missing proofs and distinguish local results from release qualification.

**Boundary** — Readiness review grants no version edit, tag, signing or publication. Respect the separate release authorization.

**Verify and return** — Return target, revision, readiness verdict, blockers and next authorized step. Never infer platform success from another build.

[Relevant guidance](../../../docs/development/DEVELOPMENT.md#publishing-steps)
