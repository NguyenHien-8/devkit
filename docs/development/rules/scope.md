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
- During a failure preserve the diagnostic and last known good state. Check for partial effects
  before retrying a mutation. Never discard another writer's work to unblock yourself.
- Each new attempt must test a different hypothesis or follow a changed condition. If results
  repeat, narrow the failing boundary or compare a known good case. With no discriminating
  check left, report evidence, uncertainty and the specific missing input. Continue independent work.
- Approval to edit does not authorize publishing discussions, releasing packages or destructive
  recovery. When authorized to speak for someone, identify the agent where needed and use neutral language.
