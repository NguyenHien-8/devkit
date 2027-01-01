---
name: devkit-test
description: Use to select or extend DevKit regression coverage for a named contract or failure.
---

# DevKit · Test

**Inputs** — Invariant, observable wrong result, existing suites and permitted environments.

1. Trace the diff to affected consumers and [select the impact level](../../../docs/development/rules/verification.md#choose-evidence-by-impact).
2. Compare existing fixtures and [usable evidence](../../../docs/development/rules/verification.md#builds-and-reuse) with the observable failure each criterion should catch.
3. Exercise the highest-risk behavior early. Combine overlapping checks and run missing cases in isolation where appropriate. For suite-only failures compare isolation and sequence. Use `bun src/app/cli.ts quality inspect --json` or `quality plan <capability> --json` when provider choice or scope is uncertain. For a Task selecting a [quality profile](../../../docs/guides/CLI-INSTRUCTIONS.md#quality-profiles-and-gates), check `bun src/app/cli.ts quality status --task <id> --json` before authorizing work. For Code Quality changes compare native and CLI results using [filtered reports](../../../docs/development/standards.md#inspect-a-quality-report).

For coverage changes, compare the [native reports and inventory](../../../docs/development/QUALITY.md#multi-source-collection) on the same selection. Exercise a rejected campaign before relying on an export.

For a [checkpointed Task](../../../docs/development/rules/scope.md#task-continuity), use `continuity run` for authorized managed checks. For nonportable checks use `run` inside a [live session](../../../docs/guides/TASK-CONTINUITY.md#keep-a-verification-session-open). Use `--next` to advance on success and `--artifact` for an identified build output. Inspect the result before deciding what remains.

For [scope and MCP changes](../../../docs/development/standards.md#scope-and-transport), exercise duplicate IDs under different owners and a grant invalidated while waiting to write.

**Boundary** — If execution is excluded, deliver a proposed check and identify it as unrun.

**Verify and return** — Return case, command, platform, expected versus actual outcome and residual risk. Confirm the assertion detects the specified defect.

[Relevant guidance](../../../docs/development/rules/verification.md#test-design)
