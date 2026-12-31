# Verification and review

Map acceptance criteria and the Task's Definition of Done to the smallest checks that demonstrate
the outcome. Honor explicit limits. Report excluded checks as NOT_RUN and unavailable prerequisites
as BLOCKED. Distinguish PASS from FAIL with commands, observations and platform. Never infer a pass.

| Change | Evidence |
| --- | --- |
| Documentation and instructions | Resolve links and anchors, inspect command definitions and compare related guidance. Exercise shipped help when its behavior changes and execution is allowed. |
| TypeScript or formatting | Run `bun run check:types` for TypeScript and `bun run check` for lint and formatting. Neither replaces behavioral checks. |
| Behavior or shared infrastructure | Exercise affected supported flows. Expand to full suites for broad risks. Include failure paths and competing writers where relevant. |
| Human interface | Inspect rendered states, keyboard and focus, narrow layouts and recovery. Exercise interactive terminal changes. |
| Distribution | Check involved targets, runtime assets and the compiled executable. Follow [delivery](../../../CONTRIBUTING.md#git-workflow). |

Use [test layout](../DEVELOPMENT.md#test-layout) and the [CI runner](../../../scripts/ci/run-ci-tests.ts).
Preserve separate serial DOM and parallel passes. Recheck affected behavior after corrections.
Do not broaden a successful run without a new risk, requirement or change.

## Test design

Before adding a unit test for a single function, run `cccc --pretty <source-file>` and read that function's `cognitive`
score. If the score is **5 or lower**, skip the unit test unless the behavior being tested depends on a regular
expression. Tests of a supported flow may exercise functions of any score. [cccc documentation](https://github.com/moznion/cccc#usage)

Test domain rules, public contracts, and observable behavior. Before adding or extending a test, inspect existing coverage
and identify the supported rule, the concrete wrong result it would catch, and the smallest missing check. Prefer
extending relevant coverage over duplicating it across layers. Zero new tests is valid when existing checks prove the
requested result.

Use isolated fixtures and temporary directories, with cleanup, rather than the repository's live devkit. Avoid assertions
that merely repeat fixture data, private implementation details, or decorative wording. Exact values are appropriate when
a documented command or protocol requires them. For a bug fix, show the regression test failing before the fix and passing
after it when practical.

Follow [failure recovery](scope.md) before rerunning. Do not weaken assertions, narrow scenarios, increase timeouts, or add retries just
to get a pass. If a test passes alone but fails in the suite, investigate isolation and shared state. Ask only when a
missing decision blocks the supported fix; continue evidence-based debugging within scope.

## Review

The agent performs its own specification and quality reviews. Compare the result with the request, manifesto, documented
behavior and any applicable acceptance criteria and Definition of Done. Trace the changed flow as a junior developer and ask:

- Can I find where a similar change belongs and follow the data and control flow?
- Do names and contracts explain ownership and correct use?
- What could I misunderstand or accidentally break?
- What code, state, or indirection can be removed without changing required behavior?

For code changes, after required checks pass, use the `codehygiene` skill to review the changed code. Focus on
findings in the lines you changed. Apply suggestions that make the code easier to follow and preserve its behavior.
[Code Hygiene instructions](https://github.com/brianbell-x/codehygiene#use)

Apply reasonable review findings within the approved scope and rerun affected checks. Ask for approval only when
applying a finding would change the scope. Prefer clearer structure over comments that explain hidden conventions.

For substantial domain or architecture changes, or when explicitly requested, obtain one cold simplicity review after
focused checks. Give that reviewer the scope, diff, and repository without conversation history; ask it to explain the
flow and identify removable complexity. Apply in-scope findings, then perform the specification and quality reviews.
Finally, obtain one separate complexity review with the full conversation context. Small fixes, small behavior-preserving
refactors, and documentation changes use the agent's own review unless external review is explicitly requested.

Reviews must not invent requirements, support commitments, or speculative edge cases. A finding blocks completion only
when it identifies an unmet accepted requirement, Definition of Done item, manifesto rule, documented public contract, or
reproduced failure in the supported flow. Keep other improvements as optional follow-ups. Limit re-review to original
findings and regressions from their fixes; do not turn each round into a new general audit.

Stop when the requested result is verified, required reviews are complete, and no supported blocking finding remains.
Record evidence against the requested outcome and any task criteria. Report what changed, how it was verified,
and any remaining limitations.
