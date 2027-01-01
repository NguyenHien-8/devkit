---
name: devkit-plan
description: Use to sequence complex DevKit work with dependencies, multiple consumers or consequential transitions.
---

# DevKit · Plan

**Inputs** — Active Task and revision, criteria, linked requirements, owners and execution limits.

1. Use `bun src/app/cli.ts task flow --json` only to assess dependencies, resolve blockers or plan across Tasks. Separate prerequisites from independent increments.
2. Follow the [planning model](../../../MANIFESTO.md#collaborative-planning). For linked work, inspect `bun src/app/cli.ts specification view <id> --json` and use `task list --specification <id> --ready --json` to order work. Keep shared constraints in the specification. Map each increment to a criterion and [evidence](../../../docs/development/rules/verification.md#choose-evidence-by-impact). Group steps sharing a check.
3. Identify irreversible points, interruption risks and recovery evidence. If a persistent Implementation Plan helps, preserve existing decisions and save it with `bun src/app/cli.ts task edit <id> --revision <revision> --plan "..."`. On conflict re-read and reconcile.

**Boundary** — A plan cannot broaden scope. Do not create Tasks for mechanical steps or request approval again for settled choices.

**Verify and return** — Return ordered actions, dependencies, checkpoints and the next check. Use the edit confirmation and returned revision. Inspect the saved Task if uncertain.
