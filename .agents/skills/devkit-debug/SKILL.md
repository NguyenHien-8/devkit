---
name: devkit-debug
description: Use to explain a DevKit failure, intermittent regression or incorrect output.
---

# DevKit · Debug

**Inputs** — Expected result, failing command or action, environment and earliest diagnostic.

1. Consult Task Notes and the [recovery rule](../../../docs/development/rules/scope.md#failure-recovery). For recurring symptoms, [compare prior findings](../../../docs/development/rules/verification.md#dogfooding-and-continuous-improvement) before selecting a probe. Reduce to an isolated case. Compare inputs, versions, timing and shared state with a passing case.
2. Trace to the first divergent boundary. Predict the observation that would falsify the leading explanation and collect it.
3. If a fix is authorized, change the causal condition and replay the original case and its nearest control.

**Boundary** — Do not mask symptoms or repeat an exhausted hypothesis.

**Verify and return** — Return reproduction, evidence for or against the cause, change if any and regression result. Label unresolved hypotheses.

[Relevant guidance](../../../docs/development/rules/scope.md)
