# Task continuity

Use `devkit continuity` for work that may outlive a session. The current Markdown Task owns the requirements, acceptance criteria, decisions and final status. The checkpoint summarizes where to continue and pins the observed inputs. It cannot authorize changes, restore a file or change Git state.

## Save and resume

For a linked Task, `resume --json` and `bootstrap --json` show `planning` with
the current assessment, dependency blockers, supporting references and pinned
links. Open `specification view <planning.links.specification> --json` and
`roadmap view <planning.links.roadmap> --json` when present, in the same owner.
Read the Task for the criteria named by `unchecked`. Checkpoints retain a digest
of planning context. A changed requirement or an older linked checkpoint without
that digest raises `planning` drift. Reconcile before saving. If links are
unavailable, inspect the record and restore access or correct the link first.
Acceptance and check reuse remain separate decisions.

Start before editing or launching long commands. In the default store, append `--checkpoint codex` to `task create` or a single `task edit` with an explicit active status, for example `devkit task edit TASK-1 -s "In Progress" --checkpoint codex`. The Task is persisted first. If publication fails or stops, inspect the Task and store before retrying. Avoid repeating a create.

For existing work use `devkit continuity start TASK-1 --agent codex --next "Inspect parser fixtures"`. This also accepts a custom store for standalone projects. Repeating start returns the existing ID and progress unchanged. Resume before proceeding. A sealed checkpoint stays sealed. Alternatively a first `save` can capture the full plan as below.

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

On account change check `continuity storage --agent codex`, the selected owner, checkout and agent family. `discover` includes active Tasks missing a checkpoint in this scope (`uncheckpointed`), reopened work with sealed history (`reopened`), identity mismatches and damaged checkpoints. Each prevents automatic selection of another Task. No other user's store is searched. Recover missing progress from Task notes and working changes, confirming each completed step.

Inspect `recovery` before following `progress.next`. Wait for running work, investigate interrupted operations and reconcile drift. Compare the original `results[].outcome` with current evidence status. `ready` only describes checkpoint gates. The Task still owns acceptance, permissions and completion.

## Reconcile an authorized scope change

Inspect `resume` before changing selections. For example, if a specification moved and an optional probe was retired, use the current checkpoint ID and record why.

```sh
devkit continuity save TASK-1 --agent codex --expected <id> --accept-drift --retire-input src/parser.ts --input src/reader.ts --retire-check probe --scope-change "Reader replaces parser and the exploratory probe is complete"
devkit continuity run TASK-1 --agent codex --expected <new-id> --check test --name unit --file tests/reader.test.ts --scope-change "Unit gate moved with the reader" --allow-execution
```

Only retire existing pins or optional checks. A missing file can be retired by its original relative path. Replacement pins must resolve in the current project. Shared pin changes invalidate the checks that rely on that baseline. Earlier snapshots keep the old measurements. Required names cannot be retired. Replace a selection under its original name and check kind only with approval for the new scope. The replacement must pass before it counts. Task criteria and independent gates still apply.

## Manage verification

```sh
devkit continuity run TASK-1 --agent codex --expected <id> --check test --name unit --file tests/parser.test.ts --allow-execution --next "Build the CLI"
devkit continuity run TASK-1 --agent codex --expected <new-id> --check build --artifact dist/app --allow-execution --next "Smoke-test the CLI"
devkit continuity verify TASK-1 --agent codex --json
```

For a Task with a [quality profile](CLI-INSTRUCTIONS.md#quality-profiles-and-gates),
use `--check quality` on the managed run. Resume shows the gate, current references
and remaining checks. Reconcile drift before authorizing another run. A matching
portable receipt can satisfy a check without running the tool again. The original
checkpoint and owner locks still apply.

Replace angle-bracket placeholders. Use `--require` on save to add mandatory labels. Choose a distinct stable name for each selection. Built-in names are reserved for their corresponding check. `biome`, `types` and `test` use [Code Quality](CLI-INSTRUCTIONS.md#code-quality). For tests choose a file, a repository profile with `--profile`, or the default discovery. `build` invokes only the declared Bun build script and records process evidence. Trust the project and its installed tools before enabling execution. Scripts can write files or start subprocesses. The default execution deadline is 600000 ms. Override with `--timeout-ms`.

The runner saves immediately before execution and after settlement. A missing completion indicates possible interruption. Check processes and partial outputs first. Only after the process stops, use `save --expected <id> --confirm-stopped`, reconcile drift if necessary and address the interrupted check. Manual commands outside this runner are not intercepted. Record their evidence on the Task.

Use `run --next` to publish the next action together with a verified test, lint or type result or a successful build. Failures, cancellation and stale results retain the prior action. `--artifact` pins a direct project-relative build output by SHA-256. A missing or substituted file invalidates the evidence. A newly ignored output may update the Git inventory only when it explains the entire change. The digest alone cannot certify the build environment or authorize reuse across sessions.

### Keep a verification session open

Start `devkit continuity session TASK-1 --agent codex --allow-execution` in the selected project. Set any `--store` and `--related` options at launch. Use a trusted terminal or pipe. Send one JSON array of arguments per line on stdin. Wait for each JSON response and use its exact checkpoint ID for the next mutation. For example, with an existing checkpoint and a build to verify, replace the placeholders as you proceed.

```jsonl
["status"]
["run","--expected","<current-id>","--check","build","--allow-execution"]
["status"]
["review","--expected","<run-id>","--same-session","--review","Reviewed build output and checked inputs"]
["close","--expected","<review-id>","--same-session","--confirm-acceptance"]
```

Each run requires permission both at launch and on that action. Inspect results and outstanding criteria before continuing. You can also use `resume` and `save` to reconcile progress within the session. Complete the Task separately and reconcile its revision before final review. Use the latest ID after any save.

The live Core tracks only the checks it ran successfully for the exact checkpoint in this store. A progress save in that session can preserve observations while a write by another session or previous-snapshot recovery breaks the chain. Closing, end of input, a command error or a failed run ends the CLI session. A separate CLI invocation starts fresh. No session proof travels in the checkpoint, handoff or binding.

### Interpret evidence

`drift` describes the entire recovery state. Inspect each entry in `results` separately. The checkpoint retains the Code Quality fingerprint, project identity, limitations and selected paths. Profile passes include file lists, options and a digest of the plan. The reader verifies the saved selection, including ignored files and resolved project executables, without running discovery or storing raw environment variables.

- `reusable` requires a current, verified, portable result. `verify` succeeds only with reusable evidence and all required checks satisfied. Recheck applicability independently.
- `review-required` covers nonportable results, including profiles and builds. A Task progress edit can leave a result reviewable if its requirements, other checkout inputs and check fingerprint still match. Reconcile drift first. Check `rerun` for names requiring fresh execution in a [live session](#keep-a-verification-session-open). Until those checks run, `ready` is false. Pass `--same-session` on both `review` and `close` to opt in to using session-local results. DevKit verifies the session automatically. Inspect limitations such as undeclared dependencies and any Task or Git inputs consumed by the check. Document the basis on the Task. The flag cannot make evidence portable.
- Rerun stale, interrupted or uncertain checks. Old snapshots remain readable. Measurements without a verifiable input basis require a fresh run. Unverified Code Quality results cannot satisfy review. Non-Git projects can still record progress and manual evidence on the Task.

When `canRevalidateProfile` is true, independently confirm the environment and inputs. In a live session repeat the original authorized `run --check test --profile <profile>` with its original name, current `--expected`, `--allow-execution` and `--revalidate-profile`. This executes discovery only. It requires reusable Code Quality evidence, an unchanged clean revision and matching inputs and plan, including flags and environment digest. Success reports `revalidated: true` and retains the original measurement for live review. If discovery differs, run the affected profile normally.

## Handoff and completion

`export TASK-1 --agent codex --expected <id> --confirm-export` prints a summary and SHA-256 digest for an approved recipient. No raw tool streams, Task bodies or local worktree paths are included. Compare the trusted digest using `resume TASK-1 --agent codex --handoff <sha256>` on the original workspace. The digest checks consistency, not authorship. Use a trusted channel. Export does not import state or transfer permissions.

Complete the authoritative Task through normal Task commands. Reconcile its final revision, set `--pending none --blockers none`, and document remaining limitations. Record `review TASK-1 --agent codex --expected <id> --review "Reviewed acceptance and evidence"` only after actual review. A save or new run clears it. Use the resulting ID for `close TASK-1 --agent codex --expected <id> --confirm-acceptance`. Closure requires the terminal Task status, all checklist items, no pending work, no blockers and satisfactory checks. It seals the checkpoint only.

## Storage and recovery

Run `devkit continuity storage --agent codex` to locate the selected owner's private folder.
[Version 2 external workspaces](EXTERNAL-STORAGE.md#upgrade-a-flat-workspace) use
`continuity/agent-<family>-<suffix>/<Task-ID>/` under the owner. The Task directory
contains `current` and immutable digest-named snapshots. Older and imported
checkpoints can also have a separate `previous` file. Session
bindings stay in the owner's agent folder. A store override cannot redirect these writes.

After upgrading, select the original owner and preview
`devkit continuity migrate --agent codex --json`. Supply the original `--store`
if customized. Restore detached owners first. Repeat with `--apply --expected DIGEST`
using the returned revision. Migration verifies the old physical identity, Task
creation dates, snapshot hashes, pointer history and bindings. Changes to selected
Tasks invalidate the preview. Completed and archived records retain their history
without becoming active. Resolve missing or ambiguous Task identities before
retrying. Migration publishes a new family folder only if absent. Original files remain intact. An interrupted copy can be retried after
checking for an existing destination. Retain private staging folders for inspection.
After migration, reparenting or source rebinding, resume read-only, check grants
and reconcile owner drift with an explicit save before relying on new evidence.

If an older writer stopped after updating `previous`, both pointers can name
the same snapshot. Resume and migration keep that published snapshot and
resolve its predecessor from verified history. The first snapshot has no
predecessor. An unpublished successor stays in the history and never becomes
current by timestamp. Migration rejects missing parents, unrelated pointers
and invalid snapshots. Close other writers before retrying. Expired empty
Task locks can stay in place during migration.

Standalone projects and flat workspaces use `~/.devkit-continuity`. Optionally supply the same absolute `--store` on each command. Choose a local private directory outside Git and project data with an existing parent. Restrict Windows ACLs to the authorized OS user. On Unix the store must be user-owned and private. Account switching assumes authorized access to this same local workspace and store.

Snapshots are immutable versioned JSON addressed by SHA-256 under an owner,
worktree and family namespace. Each save verifies the new snapshot under lock,
then replaces `current` atomically with a manifest containing both snapshot IDs
and a checksum. The first save over a legacy pair upgrades it in place. Leave
any old `previous` file unchanged. Reads and migration previews do not rewrite it.

If the current snapshot is damaged, use `resume TASK-1 --agent codex --recover-previous` to inspect the previous valid snapshot. A broken manifest or ambiguous history can prevent recovery. Preserve the store and inspect a trusted backup before proceeding. Reconcile intervening work before an explicit `save --recover-previous --expected <previous-id>` with the same Task and agent. If that snapshot shows a running check, inspect the real process and partial effects before also passing `--confirm-stopped`. Recovery refuses an active run. Use `status` to inspect a live check without waiting for the writer. Loss of the owner or execution lock cancels managed work and waits for subprocess cleanup. Reconcile any unfinished operation before rerunning it. Local storage is trusted, unencrypted and retained until explicitly cleaned up by its owner.
