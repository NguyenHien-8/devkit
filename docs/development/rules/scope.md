# Scope and recovery

Use the [development workflow](../../../CONTRIBUTING.md#development-workflow) for authority and task state.
Distinguish requested outcomes from examples, reports, old plans and proposed future work.
Identify the actor, entry point and observable result. For maintenance name the invariant to preserve.
A specification defines outcomes and exclusions. A plan orders implementation and evidence.
Keep both on the Task when needed. Do not require separate artifacts for a small change.

- Trace every change to a criterion, supported contract, named invariant or reproduced defect.
  Keep unrelated cleanup, fallback behavior and speculative support out of the diff.
- Record assumptions separately from facts. When evidence contradicts the proposed approach,
  explain the consequence and present a supported alternative. If you misread scope, stop that
  part, identify your edits and correct only your own changes once intent is clear.
- Approval to edit does not authorize publishing discussions, releasing packages or destructive
  recovery. When authorized to speak for someone, identify the agent where needed and use neutral language.

## Task continuity

For implementation spanning sessions or at risk of interruption, use
[Task Continuity](../../guides/TASK-CONTINUITY.md) with `bun src/app/cli.ts continuity`.
Before implementation or long checks, add `--checkpoint <family>` to the active Task claim
or use `continuity start <id> --agent <family>` in the selected store. Confirm the ID and
resume an existing checkpoint before editing. Record the first concrete next step.
Save completed work, pending steps and the next action at milestones, on blockers and
before handoff. Keep scope, progress and evidence on the Task. A single routine edit
needs no separate checkpoint unless a handoff becomes necessary.

On return, bootstrap or resume read-only first. Check the current Task, authorization,
owner, drift and partial effects before acting. After an owner move or [storage upgrade](../../guides/EXTERNAL-STORAGE.md#upgrade-a-flat-workspace), reopen the selected owner and reconcile stale evidence before continuing. Use managed checks when applicable.
Apply [evidence reuse](verification.md#builds-and-reuse) to every result. A summary,
review or binding never grants permission or promotes an unverified check. At completion
reconcile the final Task, review acceptance and close any active checkpoint. If closure
is blocked, record the unresolved action and retain the last valid snapshot.

## Failure recovery

Preserve the last good state. Check partial effects before retrying a write. Never discard another
writer's changes. On active tasks use [Task Notes](../../../CONTRIBUTING.md#development-workflow)
for recurring failures or handoff. [Check for earlier findings](verification.md#dogfooding-and-continuous-improvement)
when a symptom recurs. Append the command and failure signature, relevant revision and
environment, attempted fixes and results, remaining hypotheses and next discriminating check.
Redact secrets. For read-only investigation report this evidence without mutating records.

Before repeating a check, suite or build, identify the earliest failing boundary and compare
prior attempts. State what changed or which observation would disprove the hypothesis.
If the signature repeats without new evidence, stop the retry and isolate a
smaller boundary or compare a known good control. When no discriminating check remains, report the
blocker, evidence and exact missing input. Escalate consequential decisions to a maintainer.
Continue independent authorized work.
