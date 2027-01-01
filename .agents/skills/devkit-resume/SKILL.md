---
name: devkit-resume
description: Use after interrupted DevKit work or for a task handoff.
---

# DevKit · Resume

**Inputs** — Task ID or search terms, intended repository and latest user direction.

1. Follow [Task continuity](../../../docs/development/rules/scope.md#task-continuity). Use `bun src/app/cli.ts continuity resume <id> --agent <family> --json` or `bootstrap` without an ID. Inspect recovery, next action, unresolved checks and live unchecked items. If missing, check `storage`, `discover` and Task Notes before starting a replacement. Follow the [evidence statuses](../../../docs/guides/TASK-CONTINUITY.md#interpret-evidence) before reusing work. For an authorized selection change, [reconcile the saved scope](../../../docs/guides/TASK-CONTINUITY.md#reconcile-an-authorized-scope-change).
2. Inspect HEAD, staged and unstaged changes and untracked files. Follow [task lookup](../../../CONTRIBUTING.md#development-workflow) to confirm the task and revision.
3. Compare the last failure signature and attempted fixes in Task Notes with current artifacts. Resume at the next discriminating check in the [recovery rule](../../../docs/development/rules/scope.md#failure-recovery). Identify who owns pending edits and [which checks remain valid](../../../docs/development/rules/verification.md#builds-and-reuse).
4. Select the first unmet criterion. For handoff record the last verified state, pending change and next check.

**Boundary** — Do not take over another assignment or replay a possibly completed write based on a summary.

**Verify and return** — Return task ID, revision, verified progress, uncertainties and next safe step. Confirm the task still matches the request.

[Relevant guidance](../../../CONTRIBUTING.md#development-workflow)
