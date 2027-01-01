---
name: devkit-resume
description: Use after interrupted DevKit work, an account switch or a Task handoff.
---

# DevKit · Resume

**Inputs** — Task ID if known, original owner, agent family, store and latest user direction.

1. Apply [Task continuity](../../../docs/development/rules/scope.md#task-continuity). Read `bun src/app/cli.ts continuity resume <id> --agent <family> --json`, or `bootstrap` without an ID. Check `storage` and `discover` for missing or ambiguous work. Match the exact Task and owner before starting a missing checkpoint. For [linked planning](../../../docs/guides/TASK-CONTINUITY.md#save-and-resume) inspect pinned requirements and review blockers before accepting drift.
2. Compare the saved next action, pending criteria and Task Notes with HEAD, staged, unstaged and untracked changes. Identify who owns each edit. Check actual processes and partial effects for running or interrupted operations.
3. Match [evidence](../../../docs/guides/TASK-CONTINUITY.md#interpret-evidence) to [reuse limits](../../../docs/development/rules/verification.md#builds-and-reuse). Separate valid work from stale results. Inspect artifact identity and any eligible profile revalidation. [Reconcile changed selections](../../../docs/guides/TASK-CONTINUITY.md#reconcile-an-authorized-scope-change) only after authorization.
4. Continue at the first unmet criterion or the [next discriminating check](../../../docs/development/rules/scope.md#failure-recovery). For handoff, save the last verified state and next action.

**Boundary** — A summary grants no takeover, command execution, restoration or replay of a possibly completed write. Never claim a previous process as the current live session.

**Verify and return** — Identify Task, revision, verified progress, unresolved checks and next safe action. State any mismatch with the current request.
