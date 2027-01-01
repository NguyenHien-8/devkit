---
name: devkit-debug
description: Use to explain a DevKit failure, intermittent regression or incorrect output.
---

# DevKit · Debug

**Inputs** — Expected result, failing command or action, environment and earliest diagnostic.

1. Use the [failure classification](../../../docs/development/rules/scope.md#failure-recovery) and prior Task evidence to select a control. Isolate the smallest case that still exposes the failure.
2. Compare inputs, versions, timing, setup and teardown. Trace the first divergence across related paths. Predict what would disprove the leading explanation and collect that observation.
3. For an authorized fix, correct the cause and replay the original case and its nearest control. Assess recurrence at the shared boundary.

**Boundary** — Do not mask symptoms or repeat an exhausted hypothesis.

**Verify and return** — Return reproduction, evidence for or against the cause, change if any and regression result. Label unresolved hypotheses.
