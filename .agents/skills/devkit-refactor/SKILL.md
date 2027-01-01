---
name: devkit-refactor
description: Use for behavior-preserving DevKit simplification or consolidation of suspected duplication.
---

# DevKit · Refactor

**Inputs** — Candidate paths, supported behavior and caller inventory.

1. Compare caller preconditions, defaults, errors, side effects, locking and lifetime. Name any meaningful differences.
2. Choose the [owner](../../../docs/development/rules/ownership.md) of the proven common invariant. Move one responsibility and update imports, exports and consumers together.
3. Compare outcomes and serialized state before and after. Search for stale references and cycles before removing obsolete paths. Keep the change separable from behavior changes.

**Boundary** — Similar syntax alone is insufficient. Leave distinct policies separate.

**Verify and return** — Return the removed duplication, preserved differences and equivalence evidence for each affected flow.

[Relevant guidance](../../../docs/development/rules/code.md)
