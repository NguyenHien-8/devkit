# Verification and review

## Choose evidence by impact

Start with the accepted outcome, the Task's Definition of Done and the actual diff
(including staged and new files). Trace affected callers, shared dependencies, public
contracts and failure modes. Select the smallest checks covering each risk. The highest
affected boundary sets the level, regardless of file count or Task size. Combine relevant
checks across levels once. Expand for shared impact, unresolved risk, mandatory gates
or explicit acceptance requirements. Distinguish a pre-existing failure with comparable
baseline evidence. Its presence cannot waive a required gate.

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
When the selected profile includes [coverage gates](../QUALITY.md#native-coverage-gates-and-reports),
check the current policy verdict as well as measurement validity.

- **Same task and uninterrupted session.** You may retain the result of a check you observed
  even with `reusable: false` only if you can account for every limitation and all relevant
  inputs since the run. Compare the captured paths and hashes, including hidden and
  ignored inputs. Verify the actual installation and commands behind a script. A lockfile
  alone is insufficient. Record the basis in Task Notes. For example, a notes-only edit
  may leave a focused parser test valid if it reads neither project records nor Git state.
  The original report still describes only the tree it checked. For managed nonportable
  checks, keep a [live continuity session](../../guides/TASK-CONTINUITY.md#keep-a-verification-session-open) through review and closure.
- **Different task, new session or handoff.** Also require `evidence.reusable: true`
  and independently match the full revision, input fingerprint, dependencies, environment
  and applicable artifacts. Never promote a same-session decision to portable evidence.
  Interpret [checkpoint evidence](../../guides/TASK-CONTINUITY.md#interpret-evidence)
  before following a saved action. A matching artifact digest alone cannot qualify a build.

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

Test domain rules, public contracts and observable behavior. Before adding or extending a test, inspect existing coverage
and identify the supported rule, the concrete wrong result it would catch, and the smallest missing check. Prefer
extending relevant coverage over duplicating it across layers. Zero new tests is valid when existing checks prove the
requested result.

Use isolated fixtures and temporary directories, with cleanup, rather than the repository's live devkit. Avoid assertions
that merely repeat fixture data, private implementation details, or decorative wording. Exact values are appropriate when
a documented command or protocol requires them. For a bug fix, show the regression test failing before the fix and passing
after it when practical.

Preserve assertions, coverage and discovery. For suite-only failures investigate isolation
and shared state. Follow [failure recovery](scope.md#failure-recovery) before rerunning.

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
External agent plugins are optional unless expressly required. Use native procedures
for the same purpose when possible. If a required review or tool is unavailable, record
BLOCKED, label alternative evidence separately and escalate before delivery.
A substitute cannot satisfy a required gate.

Block on unmet criteria, binding rules, documented contracts or demonstrated failures.
Separate optional improvements from blockers.

## Dogfooding and continuous improvement

Use [Tasks](../../../CONTRIBUTING.md#working-with-tasks) as the development record.
Choose the native capability that answers the question. Trace ownership with the
Architecture Map, verify supported behavior with [Code Quality](../standards.md#code-quality),
recover via [Task Continuity](scope.md#task-continuity), and use CLI or authorized
[MCP](../standards.md#scope-and-transport) paths when they exercise the real workflow.
Keep independent gates and [reuse requirements](#builds-and-reuse) intact.

At acceptance, assess defects, friction, repeated failures, redundant execution,
missing capabilities and unnecessary context. With no actionable finding, check
the item and move on. No extra report, change, Task or check is needed.

For each actionable finding, add only new evidence or conclusions to Task Notes.
Use the [development contexts](../../../MANIFESTO.md#developing-devkit) to classify by
the owner of the correction. Choose **DevKit Development** for internal practice or
**DevKit Product** for behavior in managed projects. If effects span contexts, describe
the other impact in the same finding. Preserve historical labels and evidence.

Include the observation, impact, confirmed cause and recommended action. For unknown
or recurring causes use [failure recovery](scope.md#failure-recovery). Correct authorized
in-scope defects at their shared cause and verify the regression. Update guidance only
for reusable lessons within scope. Defer unrelated improvements in the same notes.
A finding grants no authority to create follow-up Tasks or expand the change.

For later evaluation, use available Task history, verification and delivery records
to compare first-pass CI success, reopened Tasks, recurring or escaped defects,
redundant checks, context consumption and completion time. Compare equivalent scopes
and mark missing observations unknown. No telemetry, new reporting step or quotas.

## Completion

Check the final change against the Task's own criteria and Definition of Done.
[Project defaults](../../../devkit/config.yml) apply to new Tasks. Preserve earlier checklists.

- **Completeness** — Account for every applicable requirement, consumer and mandatory gate.
- **Correctness** — Connect each criterion to observable results, including relevant rejection and recovery behavior.
- **Coherence** — Check ownership, supported contracts, preserved behavior, conventions and documentation against the scoped diff.

Record commands or reused evidence with origin, revision, scope, platform, outcomes,
limitations and required review results on the Task. Use PASS or FAIL for executed
checks, NOT_RUN for omitted checks and BLOCKED for missing prerequisites. Never
rewrite historical results or count invalidated evidence as a pass.

Use the following descriptions in existing evidence records only. They are independent
claims about a particular revision and scope. They do not change Task statuses.

| Claim | Required observation |
| --- | --- |
| Implemented | The scoped change exists in the inspected diff. |
| Locally Verified | Applicable local checks passed on the identified inputs. |
| Integration Verified | The named components or surfaces were exercised together successfully. |
| CI Verified | The required CI results for that revision were observed passing. |
| Release Qualified | Required target, packaging, signing and release gates were verified for the release candidate. |

A local pass says nothing about unobserved CI or release results. Qualification
does not authorize publication. Keep unmet criteria open. Record blockers and
follow the [stop conditions](scope.md#when-to-stop). Once all mandatory criteria,
reviews and Definition of Done items are satisfied and no blocking finding remains,
write the final summary, mark the Task Done and [seal active work](scope.md#task-continuity).
Report any blocked closure. Do not use a forced transition to substitute for proof.
