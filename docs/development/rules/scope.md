# Scope and recovery

## Goal and authority

Use the [development workflow](../../../CONTRIBUTING.md#development-workflow).
An explicit implementation request authorizes the stated scope. Distinguish it
from examples, old plans, reports and future direction. Name the actor, entry
point, intended result, exclusions and behavior that must survive the change.

- Resolve routine reversible choices from current evidence. Surface material assumptions
  and tradeoffs. Pause only the affected action for consequential ambiguity, conflicting
  authority, a material scope change or a required review. Escalate the unresolved
  decision to the responsible human with the evidence and consequences. Honor prior approvals.
- Trace each change to a criterion, contract, invariant or verified defect. Preserve
  unrelated work. If the proposed approach conflicts with evidence, explain the effect
  and choose a supported alternative within scope. Correct only your own mistaken edits.
- When requirements change, compare the new decision with the linked specification
  and work already performed. Reassess affected Tasks, dependencies and evidence.
  Preserve valid results and user decisions. Record supersession and remaining work.
- Editing authority does not grant permission to publish discussions, release packages
  or perform destructive recovery. When speaking for someone with authorization,
  identify the agent where needed and use neutral language.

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
owner, drift and partial effects before acting. After an owner move or
[storage upgrade](../../guides/EXTERNAL-STORAGE.md#upgrade-a-flat-workspace), reopen
the selected owner and reconcile stale evidence before continuing. Use
[managed verification](../../guides/TASK-CONTINUITY.md#manage-verification) for
supported authorized checks. Record manual results separately.

Apply [evidence reuse](verification.md#builds-and-reuse) to every result. A summary,
review or binding never grants permission or promotes an unverified check. Before
marking work Done, reconcile pending steps and evidence. After the Task reaches
its terminal status, save its final revision, review and close the checkpoint.
If closure is blocked, record the unresolved action and retain the last valid snapshot.

## Failure recovery

Classify the observation before modifying code. Treat the classification as provisional
until a discriminating check supports it.

| Classification | First distinction |
| --- | --- |
| Product Defect | Reproduce the contract violation with valid inputs at the owning boundary. |
| Regression | Compare a known working revision or result with equivalent inputs and locate the first difference. |
| Test or Fixture Defect | Compare expected behavior, setup, isolation and teardown with a passing control. |
| Environment or Toolchain Issue | Compare platform, permissions, installed tools and configuration before changing product code. |
| Intermittent Failure | Capture ordering, contention and resource lifetime across passing and failing observations. |
| Evidence Gap | Identify the missing observation or invalid input and obtain only the necessary evidence. |
| Optional Improvement | No criterion or contract fails. Defer under [Dogfooding](verification.md#dogfooding-and-continuous-improvement). |

Start at the earliest divergence. Compare callers and sibling implementations before
selecting a correction. For repeated scanner cleanup failures, compare worker shutdown,
file handles and fixture disposal across scanners before changing an individual test.

For recurring failures, search prior Tasks by signature. In the current Task Notes link relevant
findings and add only new evidence, attempted corrections, rejected hypotheses and the
next check that could distinguish remaining causes. Include relevant environment,
command and revision. Redact secrets. Report read-only findings without editing records.

Preserve the last good state. Inspect partial effects before retrying a write.
Repeat a failed procedure only after relevant inputs change or when a new observation
can separate explanations. Stop a repeated failure with no new evidence. Isolate a
smaller case or use a known good control. Never suppress diagnostics, weaken assertions,
increase timeouts or add retries to obtain a pass.

## When to stop

When no evidence-based action remains, report the specific blocker, evidence and
missing input. Continue independent authorized work. Once [acceptance](verification.md#completion)
is satisfied, stop investigation and speculative changes. Proceed only with the
remaining authorized delivery and reporting.
