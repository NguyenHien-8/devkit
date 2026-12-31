---
name: devkit-test
description: Use to select or extend DevKit regression coverage for a named contract or failure.
---

# DevKit · Test

**Inputs** — Invariant, observable wrong result, existing suites and permitted environments.

1. Map the invariant to an existing fixture and the narrowest layer that can observe the failure.
2. Choose discriminating cases such as two owners with the same ID or a stale revision. Apply the test design rule before adding coverage.
3. For [Code Quality](../../../docs/development/standards.md#code-quality), compare native and CLI results before treating them as equivalent.
4. Run authorized focused checks with isolated state. Expand when a shared boundary is implicated. Compare failures in isolation and in sequence.

**Boundary** — If execution is excluded, deliver a proposed check and identify it as unrun.

**Verify and return** — Return case, command, platform, expected versus actual outcome and residual risk. Confirm the assertion detects the specified defect.

[Relevant guidance](../../../docs/development/rules/verification.md#test-design)
