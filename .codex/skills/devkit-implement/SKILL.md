---
name: devkit-implement
description: Use for authorized DevKit behavior changes spanning a domain operation and its consumers.
---

# DevKit · Implement

**Inputs** — Active task, accepted examples, relevant rule and existing execution path.

1. Locate the closest supported flow and coverage. Identify the intended difference and an adjacent invariant.
2. Change the owning operation first. Propagate necessary changes to adapters, UI, shipped guidance and packaging.
3. Exercise the accepted example through its entry point and compare adjacent behavior. Review the diff against the task.

**Boundary** — Pause affected work if a new public contract or data transition falls outside authorization.

**Verify and return** — Return criterion-by-criterion evidence, touched consumers, remaining risks and delivery prerequisites.

[Relevant guidance](../../../docs/development/rules/verification.md)
