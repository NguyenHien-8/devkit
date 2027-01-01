# Verification and review

## Choose evidence by impact

Start with the accepted outcome, the Task's Definition of Done and the actual diff
(including staged and new files). Trace affected callers, shared dependencies, public
contracts and failure modes. Select the smallest checks covering each risk. The highest
affected boundary sets the level, regardless of file count or Task size. Combine relevant
checks across levels once. Escalate if a dependency or uncertainty leaves a risk uncovered.

| Level | Impact | Local evidence |
| --- | --- | --- |
| L0 | Documentation or guidance | Check content, links, anchors, command definitions and consistency. Compare protected blocks. For a project default, verify its effective value in an isolated fixture. |
| L1 | Localized implementation | Run applicable lint, type checks and focused tests for the changed rule and adjacent invariant. |
| L2 | Feature, UI or CLI | Cover affected unit, integration and behavioral paths, including errors and public output. Inspect rendered states, keyboard, focus, narrow layouts and recovery for UI changes. Exercise interactive terminal changes. |
| L3 | Core, shared infrastructure or critical boundaries | Run affected profiles and integration cases. Exercise denial, isolation, malformed inputs, competing writes and recovery where relevant. Expand to full suites for broad or uncertain reach. |
| L4 | Release, packaging or platform | Qualify affected targets comprehensively, including native builds, assets, installation and executable smoke tests. Follow [release safeguards](../../../CONTRIBUTING.md#changelog-and-release-preparation) for release work. |

Run `bun run check:types` for TypeScript and `bun run check` for TypeScript or other
changes covered by lint or formatting. Exercise shipped help when its behavior changes. Use the
[development commands](../DEVELOPMENT.md#local-development) and [test layout](../DEVELOPMENT.md#test-layout).
Preserve [CI discovery](../../../scripts/ci/run-ci-tests.ts), isolation, parallel Core and serial DOM
passes. A local selection never waives required checks, security controls, CI jobs or release gates.

## Builds and reuse

Run `bun run build` and exercise the resulting executable when required by distribution,
the runtime behavior under test, affected artifacts or explicit acceptance criteria.
For example, a changed embedded guide needs a compiled check even if its source is Markdown.
A contributor guide alone needs no executable. Rebuild only when a relevant input or target
changed, the artifact cannot be verified or a fresh build is required.

Before repeating a check, compare the accepted behavior and the inputs it exercised.
For [Code Quality](../standards.md#code-quality), always require `status: passed`,
`evidence.verified: true` and the same project, HEAD, check, scope and environment.
Confirm relevant inputs, including tools, configuration, dependencies and inputs outside
the [fingerprint](../../guides/CLI-INSTRUCTIONS.md#test-profiles-and-evidence).
Keep the original report intact. Its flags alone cannot establish current validity.

- **Same task and uninterrupted session.** You may retain the result of a check you observed
  even with `reusable: false` only if you can account for every limitation and all relevant
  inputs since the run. Compare the captured paths and hashes, including hidden and
  ignored inputs. Verify the actual installation and commands behind a script. A lockfile
  alone is insufficient. Record the basis in Task Notes. For example, a notes-only edit
  may leave a focused parser test valid if it reads neither project records nor Git state.
  The original report still describes only the tree it checked. For managed nonportable
  checks, keep a [live continuity session](../../guides/TASK-CONTINUITY.md#keep-a-verification-session-open) through review and closure.
- **Different task, new session or handoff.** Also require `evidence.reusable: true`
  and independently match the full revision, input fingerprint, dependencies and environment. Never promote
  a same-session decision to portable evidence.

If any required comparison is missing, changed or uncertain, rerun the affected checks
and consumers. Preserve independent results. Always honor fresh-run requirements.
A new HEAD invalidates revision-bound evidence.

### Commit hooks

Finish formatting scoped files before verification. Confirm the staged content matches
what was checked, including any partially staged files. Record `git write-tree` before
commit and compare it with `git rev-parse "HEAD^{tree}"` afterwards. Inspect
`git diff <saved-tree> HEAD` for differences and `git status --short` for residual edits.
If a hook changes a relevant input, revalidate the affected checks and artifacts against
the committed content before pushing. Block delivery on unexplained edits or failed checks.
An identical tree establishes content equality only. It cannot transfer a revision-bound result.

## Test design

Select by observable risk, including simple functions that enforce a contract or prevent data loss.
When assessing a single function, check whether [cccc](https://github.com/moznion/cccc#usage)
is on PATH before using `cccc --pretty <source-file>`. Cognitive complexity can guide inspection,
never exclude coverage. If unavailable, trace branches and error cases manually.

Test domain rules, public contracts, and observable behavior. Before adding or extending a test, inspect existing coverage
and identify the supported rule, the concrete wrong result it would catch, and the smallest missing check. Prefer
extending relevant coverage over duplicating it across layers. Zero new tests is valid when existing checks prove the
requested result.

Use isolated fixtures and temporary directories, with cleanup, rather than the repository's live devkit. Avoid assertions
that merely repeat fixture data, private implementation details, or decorative wording. Exact values are appropriate when
a documented command or protocol requires them. For a bug fix, show the regression test failing before the fix and passing
after it when practical.

Never weaken assertions, narrow scenarios, raise timeouts or add retries to get a pass.
For suite-only failures investigate isolation and shared state. Follow [failure recovery](scope.md#failure-recovery) before rerunning.

## Review

Self-review the scoped diff against the request, manifesto, contracts and Task criteria.
Trace the main path and the riskiest failure. Check whether a new contributor can identify
the owner, understand the names and remove unnecessary state or indirection.
For code changes use [codehygiene](https://github.com/brianbell-x/codehygiene#use) when available,
otherwise inspect the changed lines manually.

Self-review suffices for routine changes unless independent review is explicitly required.
Obtain one independent review for substantial or high-risk changes, including changes
to permission or integrity boundaries.
Choose the perspective that addresses the risk. For a cold simplicity review supply the scope,
repository and diff without conversation history. Request another review only for a distinct
unresolved risk or an explicit requirement. Check authority and availability before delegating.
If a required review or tool is unavailable, record BLOCKED, label any alternative evidence
separately and escalate before delivery. A substitute cannot satisfy a required gate.

Block on unmet criteria, binding rules, documented contracts or demonstrated failures.
Separate optional improvements. Apply in-scope corrections and limit follow-up to findings,
affected checks and regressions from the fixes.

## Completion

Record commands or reused evidence with origin, revision, scope, platform, observations
and limitations on the Task. Report PASS or FAIL for executed checks, NOT_RUN for omitted
checks and BLOCKED for missing prerequisites. Never count invalidated evidence as a pass
or rewrite historical evidence.

Stop verification when applicable criteria, Definition of Done, required checks and reviews
are satisfied and no blocking finding remains. Proceed with [authorized delivery](../../../CONTRIBUTING.md#git-workflow).
If blocked, follow [failure recovery](scope.md#failure-recovery).
