# Single-version contracts

Use [contract sources](../standards.md#versions-and-engine). Distinguish supported CLI, configuration,
published data, protocol and plugin contracts from internal TypeScript helpers. Check shipped help
and [agent guides](../../../src/features/agent-instructions/) from an installed user's perspective.

- Preserve supported behavior by default. Trace identity, defaults, errors, permissions,
  serialization and observable output across affected surfaces. Record intentional
  differences and test the shared contract at each changed boundary.
- Implement only the approved current format. Reject incompatible, missing or malformed versions
  on existing data before mutation. Initialization may create fresh configuration. Never relabel
  existing bytes, silently migrate or add speculative readers, aliases or downgrade paths.
- Before removing a legacy branch, identify the obsolete contract and inspect actual callers,
  fixtures and documentation. Keep current repair, archive, restore and storage transfer flows.
  A change to supported behavior needs a product decision. Update affected producers, consumers,
  validation, tests and shipped guidance together.
- Preserve the distinction between absent, empty and unauthorized data, including static exports.

## Record command lists

List fields on record commands share one flag rule. On edit, the plain flag (`--label`, `--dep`, `--ref`) replaces
  the whole list. Reject blank list values before writing any changes and name the matching `--clear-<items>` flag.
  Use `--add-<item>` and `--remove-<item>` for individual entries and `--clear-<items>` to empty the list. Reject
  combinations of replacement, clearing and incremental changes for the same list. On create, the plain flag sets
  the list. A plain flag never appends. New lists get the plain flag on create and all four on edit, spelled like
  `--label`. Checklists append with `--ac` and `--dod` and address items by index. For assignees, `-a` replaces the
  list and `--clear-assignees` empties it, preserving the task take-over guard. On create, `-a ""` overrides the
  default assignee. Comments are an append-only log written with `--comment`. Read filters such as
  `task list --labels` are not mutations and keep their spelling. New task and draft list fields go in
  `TASK_LIST_FIELDS` in `src/features/tasks/cli/edit-options.ts` (labels keep their own checks; see its comment). Name a new field in the edit help
  (`EDIT_LIST_MUTATION_NOTE` in `src/features/tasks/cli/edit.ts`), `src/features/agent-instructions/guides/cli-instructions/records.md`, and the list paragraph in
  `docs/guides/CLI-INSTRUCTIONS.md`.
