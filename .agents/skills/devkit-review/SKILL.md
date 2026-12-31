---
name: devkit-review
description: Use for a DevKit diff review or an assigned simplicity, quality or specification review.
---

# DevKit · Review

**Inputs** — Base, diff, accepted scope, review role and available evidence.

1. Identify the [review scope](../../../docs/development/rules/verification.md#review) and the risk to resolve. Read the actual changes and affected callers. For a cold review reconstruct the flow from scope and repository alone.
2. Trace a normal operation and the riskiest failure path. Compare with acceptance criteria, permissions and supported behavior.
3. For each issue identify location, triggering input, consequence and smallest correction. Distinguish optional simplification from blockers.

**Boundary** — Review grants no edits. Flag any residual risk outside the assigned scope.

**Verify and return** — Return prioritized findings with evidence, or an explicit no-findings result, plus coverage gaps. Verify each blocking claim against the review rule.
