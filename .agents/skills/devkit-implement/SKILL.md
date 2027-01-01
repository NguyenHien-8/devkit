---
name: devkit-implement
description: Use for authorized DevKit behavior changes spanning a domain operation and its consumers.
---

# DevKit · Implement

**Inputs** — Active task, accepted examples, relevant rule and existing execution path.

1. Apply [Task continuity](../../../docs/development/rules/scope.md#task-continuity) at the start. Locate the closest supported flow and coverage. Check a baseline example and an adjacent invariant before changing behavior.
2. Change the owning operation first and exercise the critical case. Propagate the same contract to affected adapters, UI, shipped guidance and packaging.
3. Check the accepted example and adjacent behavior through the affected entry point. Reassess [impact](../../../docs/development/rules/verification.md#choose-evidence-by-impact) against the final diff.
4. Use the [dogfooding rule](../../../docs/development/rules/verification.md#dogfooding-and-continuous-improvement) to assess the observed workflow before completing the Task.

**Boundary** — Pause affected work if a new public contract or data transition falls outside authorization.

**Verify and return** — Return criterion-by-criterion evidence, touched consumers, remaining risks and delivery prerequisites.

[Relevant guidance](../../../docs/development/rules/verification.md)
