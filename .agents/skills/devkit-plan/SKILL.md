---
name: devkit-plan
description: Use to order non-trivial DevKit work with dependencies, multiple consumers or consequential transitions.
---

# DevKit · Plan

**Inputs** — Task, accepted criteria, owners and execution limits.

1. Use the current task and revision. Inspect `bun src/app/cli.ts task flow --json` only to assess dependencies, resolve blockers or plan across tasks. Separate independent work from prerequisites.
2. Order changes by invariant and consumer. Map expected results to [impact and evidence](../../../docs/development/rules/verification.md#choose-evidence-by-impact). Group steps that share a check.
3. Identify irreversible points and recovery evidence. Save the approach with `bun src/app/cli.ts task edit <id> --revision <revision> --plan "..."` on active work, retaining relevant prior context. On conflict re-read and reconcile.

**Boundary** — A plan cannot broaden the task. Avoid splitting work solely to mirror implementation steps.

**Verify and return** — Return an ordered plan covering each criterion, dependencies, checkpoints and next action. Use the edit confirmation and returned revision. Reopen the task if the saved state is uncertain.

[Relevant guidance](../../../CONTRIBUTING.md#development-workflow)
