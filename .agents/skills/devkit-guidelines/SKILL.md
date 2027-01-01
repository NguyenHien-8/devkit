---
name: devkit-guidelines
description: Use when several approaches could meet an agreed DevKit goal and the smallest safe change is unclear.
---

# DevKit · Choose an approach

**Inputs** — Agreed outcome, existing behavior, constraints and candidate changes.

1. Apply the [engineering principles](../../../AGENTS.md#decide-what-applies). Separate facts from assumptions. Test the assumption most likely to change the choice.
2. Compare candidates against the same example and preserved invariant. Look for an existing operation that already solves part of the problem.
3. Remove edits that do not affect the result. Pair each remaining change with an observation, such as rejecting an invalid write while preserving the original bytes.

**Boundary** — Resolve reversible details locally. Use [scope and authority](../../../docs/development/rules/scope.md#goal-and-authority) for decisions that alter the goal or permissions.

**Verify and return** — Give the chosen approach, significant tradeoff and smallest decisive check. Reuse this reasoning in the Task when a plan is useful.
