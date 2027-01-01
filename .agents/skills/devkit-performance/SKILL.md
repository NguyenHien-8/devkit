---
name: devkit-performance
description: Use for measured DevKit latency, resource or throughput regressions and optimization.
---

# DevKit · Performance

**Inputs** — Target operation, representative fixture, metric, baseline and platform.

1. Hold dataset, toolchain, concurrency and cache state constant. Capture repeated baseline samples and correctness outputs.
2. Separate startup, execution and cleanup costs. Locate the dominant cost by phase. Change one supported cause at a time when authorized.
3. Repeat under matching conditions and compare dispersion, resource use and output equivalence.

**Boundary** — Do not trade correctness or isolation for speed. Report inconclusive measurements when noise dominates.

**Verify and return** — Return reproducible setup, before and after distributions with units, correctness checks and tradeoffs.

[Relevant guidance](../../../docs/development/standards.md#performance-evidence)
