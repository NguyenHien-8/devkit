# Task continuity

Use `devkit continuity` for work that may outlive a session. The current Markdown Task owns the requirements, acceptance criteria, decisions and final status. The checkpoint summarizes where to continue and pins the observed inputs. It cannot authorize changes, restore a file or change Git state.

## Save and resume

Choose the same project as for Task edits. Use the exact stored ID. From a workspace, put `--project <key>` before `continuity` or use `--project .` for the root owner. Keep the same agent family across account changes. A family name or session label selects local context and provides no authentication.

```sh
devkit continuity save TASK-1 --agent codex --objective "Validate input" --scope "Parser tests only" --completed "Reproduced empty input" --pending "Check missing values" --next "Add the missing value case" --input src/parser.ts --require unit
devkit continuity discover --agent codex
devkit continuity bootstrap --agent codex --json
devkit continuity resume TASK-1 --agent codex --json
```

After the first save, copy the latest `id` into `--expected` for each write or export. Each successful snapshot returns a new ID. Keep free text short and safe for handoff. Omit secrets, private paths, raw diagnostics and customer data. Filters reject common credentials and absolute paths but cannot classify arbitrary text. Inspect the summary before sharing. Use `--decisions`, `--blockers`, `--completed`, `--pending` and `--next` at meaningful boundaries. Omitted fields retain their values.

`status` and `resume` show live status, unchecked indexes, saved progress, revisions, drift, unfinished operations and evidence. Reconcile the Task, staged and unstaged edits, untracked files and current authorization before continuing. No command from a checkpoint runs automatically. If the Task, branch, HEAD, local changes or pinned inputs changed, review them before `save --expected <id> --accept-drift`. This records the new baseline and retains invalidated results as stale. A replaced checkout or rebound owner needs fresh authorization and its own checkpoint.

`bootstrap` selects one open checkpoint or fails on ambiguity. Bind a task with `bind TASK-1 --agent codex --session work --expected <id>` and use `bootstrap --agent codex --session work`. To switch, supply the current `binding` from `discover --session work --agent codex` to `bind --replace-binding <binding>` along with the new Task and its expected checkpoint.

For a shared external Task, `--related api ui` pins the exact registered repository keys and Git revisions as read-only references. Repeat the list in order to authorize inspection. Missing access leaves verification unresolved. Use `--input` for additional direct repository files such as a specification, never credentials. Repository commands run only on the selected source owner.

## Reconcile an authorized scope change

Inspect `resume` before changing selections. For example, if a specification moved and an optional probe was retired, use the current checkpoint ID and record why.

```sh
devkit continuity save TASK-1 --agent codex --expected <id> --accept-drift --retire-input src/parser.ts --input src/reader.ts --retire-check probe --scope-change "Reader replaces parser and the exploratory probe is complete"
devkit continuity run TASK-1 --agent codex --expected <new-id> --check test --name unit --file tests/reader.test.ts --scope-change "Unit gate moved with the reader" --allow-execution
```

Only retire existing pins or optional checks. A missing file can be retired by its original relative path. Replacement pins must resolve in the current project. Shared pin changes invalidate the checks that rely on that baseline. Earlier snapshots keep the old measurements. Required names cannot be retired. Replace a selection under its original name and check kind only with approval for the new scope. The replacement must pass before it counts. Task criteria and independent gates still apply.

## Manage verification

```sh
devkit continuity run TASK-1 --agent codex --expected <id> --check test --name unit --file tests/parser.test.ts --allow-execution
devkit continuity verify TASK-1 --agent codex --json
```

Replace angle-bracket placeholders. Use `--require` on save to add mandatory labels. Choose a distinct stable name for each selection. Built-in names are reserved for their corresponding check. `biome`, `types` and `test` use [Code Quality](CLI-INSTRUCTIONS.md#code-quality). For tests choose a file, a repository profile with `--profile`, or the default discovery. `build` invokes only the declared Bun build script and records process evidence. Trust the project and its installed tools before enabling execution. Scripts can write files or start subprocesses. The default execution deadline is 600000 ms. Override with `--timeout-ms`.

The runner saves immediately before execution and after settlement. A missing completion indicates possible interruption. Check processes and partial outputs first. Only after the process stops, use `save --expected <id> --confirm-stopped`, reconcile drift if necessary and address the interrupted check. Manual commands outside this runner are not intercepted. Record their evidence on the Task.

### Interpret evidence

`drift` describes the entire recovery state. Inspect each entry in `results` separately. The checkpoint retains the Code Quality fingerprint, project identity, limitations and selected paths. Profile passes include file lists, options and a digest of the plan. The reader verifies the saved selection, including ignored files and resolved project executables, without running discovery or storing raw environment variables.

- `reusable` requires a current, verified, portable result. `verify` succeeds only with reusable evidence and all required checks satisfied. Recheck applicability independently.
- `review-required` covers nonportable results, including profiles and builds. A Task progress edit can leave a result reviewable if its requirements, other checkout inputs and check fingerprint still match. Reconcile drift first. Pass `--same-session` to both `review` and `close` only when you witnessed the checks in this uninterrupted session and verified every limitation, including that the check did not consume changed Task or Git data. Document the basis on the Task. This is a personal attestation and cannot make the result portable. After handoff, rerun nonportable checks.
- Rerun stale, interrupted or uncertain checks. Old snapshots remain readable. Measurements without a verifiable input basis require a fresh run. Unverified Code Quality results cannot satisfy review. Non-Git projects can still record progress and manual evidence on the Task.

## Handoff and completion

`export TASK-1 --agent codex --expected <id> --confirm-export` prints a summary and SHA-256 digest for an approved recipient. No raw tool streams, Task bodies or local worktree paths are included. Compare the trusted digest using `resume TASK-1 --agent codex --handoff <sha256>` on the original workspace. The digest checks consistency, not authorship. Use a trusted channel. Export does not import state or transfer permissions.

Complete the authoritative Task through normal Task commands. Reconcile its final revision, set `--pending none --blockers none`, and document remaining limitations. Record `review TASK-1 --agent codex --expected <id> --review "Reviewed acceptance and evidence"` only after actual review. A save or new run clears it. Use the resulting ID for `close TASK-1 --agent codex --expected <id> --confirm-acceptance`. Closure requires the terminal Task status, all checklist items, no pending work, no blockers and satisfactory checks. It seals the checkpoint only.

## Storage and recovery

`storage --agent codex` shows the private folder under `~/.devkit-continuity`. Optionally supply the same absolute `--store` on each command. Choose a local private directory outside Git and project data with an existing parent. Restrict Windows ACLs to the authorized OS user. On Unix the store must be user-owned and private. Account switching assumes authorized access to this same local workspace and store.

Snapshots are immutable versioned JSON addressed by SHA-256 under an owner, worktree and family namespace. The existing native locks serialize publication and the current pointer changes atomically. A corrupt current file fails closed. Use `resume TASK-1 --agent codex --recover-previous` to inspect the previous valid snapshot. Reconcile intervening work before an explicit `save --recover-previous --expected <previous-id>` with the same Task and agent. If that snapshot shows a running check, inspect the real process and partial effects before also passing `--confirm-stopped`. Recovery refuses an active run. Detected lock loss cancels managed work and waits for subprocess cleanup. Reconcile any unfinished operation before rerunning it. Local storage is trusted, unencrypted and retained until explicitly cleaned up by its owner.
