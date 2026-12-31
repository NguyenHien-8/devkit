---
name: devkit-research
description: Use to locate ownership or explain an unfamiliar DevKit execution path.
---

# DevKit · Research

**Inputs** — Question, scope and one concrete entry point.

1. Use the architecture block in AGENTS.md for map discovery. Open the matching part or flow and note the files it claims.
2. Follow a request from adapter to service to storage or engine, then trace its return, invalidation and disposal.
3. Compare a second consumer or test with the trace. Mark stale map claims and unresolved branches.

**Boundary** — Investigation alone leaves records, scans and code untouched.

**Verify and return** — Return the path with file and symbol references, invariant owner, consumers and unknowns. Distinguish source evidence from runtime observations.

[Relevant guidance](../../../docs/development/rules/ownership.md)
