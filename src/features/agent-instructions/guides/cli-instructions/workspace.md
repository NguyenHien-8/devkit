## DevKit Workspace Overview

This folder mounts nested DevKit projects recursively via `projects` in `devkit/config.yml` (or `devkit.config.yml`). Run `devkit workspace list` to inspect project IDs, relative paths, prefixes, and task counts.

### External storage

In an external workspace, run commands from the data workspace and select the stable project key from `devkit workspace list`. Display names can repeat. Keep shared records at `--project .`. Source checkouts provide code and Git revisions. Their branches do not select different records. Never initialize or commit in a checkout to manage external records. If a source is offline, confirm the replacement before `devkit workspace relocate <id> <repository>`. Use `devkit workspace detach <id>` to retain its records for later restoration.

Run `devkit workspace scopes` for Organization, Project and Repository keys. From a bound checkout, `devkit --workspace-root <data-workspace> task list` resolves its owner. Always pair a record ID with its owner key.

`devkit mcp --workspace <data-workspace> --scope <key>` serves that subtree on stdio. Use `scopes` and `resolve_scope` before `records`, `get_record`, `search` or `architecture`. Keep each result paired with its owner. Follow page offsets and use the exact owner, type and ID for a single record. Reads return saved data. Keep inferred edges separate from authored relationships. Only use `create_task` or `edit_task` when the operator explicitly granted that key with `--allow-write` and approved the change. Include `confirm: true` and the current `scopeRevision`. Edits also require the current task `revision`. Only use `manage_task` for approved workflow changes when the operator additionally enabled `--allow-task-management`. Re-read conflicts and never broaden the grant automatically.

### Choose where to work

- Select a child with `devkit --project <key> agent-instructions` and keep that selector on each command. For example, `devkit --project <key> task list` shows the IDs to use with `devkit --project <key> task view <task-id>`.
- Use `devkit --project .` for the workspace's own records. If a child also mounts projects, these include its descendants with `--project <key>`: task, draft, milestone, doc and decision lists, `search`, `statistics`, `task flow`, and task, doc and decision `view`. Every other command works on that child's own records.
- For DevKit Architecture, match checkout paths in `devkit workspace list` and `devkit architecture project list`. The keys can differ. Use `devkit architecture --in <groma-key> view <element-id> --plain` for a child and omit `--in` for the root. See `devkit architecture agent-instructions devkit` for linking work.
- Aggregate reads across all mounted projects from the workspace root:
  - `devkit statistics` (`--section summary|actions|flow|portfolio`, `--days 30`, `--max-count 5`, or `--json`) aggregates pipeline flow, velocity, unblockers, and portfolio health
  - `devkit task flow --json` keeps each project's dependency steps separate.
  - `devkit task list` lists tasks across all projects (`--ready`, `--completed`, `--archived`, or `--needs-feedback --plain --watch` / `--json --watch` to stream open questions)
  - `devkit search "auth"` (`-a @name`, `-l label`, `--type`) searches tasks, docs, and decisions across the tree (pass `--project <project>` to `view` when an ID exists in multiple projects)
  - `devkit milestone list` lists the milestones of all projects with their progress, and linked milestones below the workspace milestone they belong to
- Manage child projects with `devkit workspace add ./shop-fe ./shop-be` and `devkit workspace remove shop-fe`.

### Where to record work

Keep task-specific choices in the task's **Questions and Answers**. Use `devkit doc` for reusable guidance and `devkit decision` only for project choices that guide future work. If the user or project has chosen another system for either, use it for that purpose.

Keep records in the project they apply to. A task can only depend on tasks in its own project. Use the workspace root for guidance, decisions and milestones shared across projects. See `devkit agent-instructions records` for `promote` and `demote`.

For a release that needs work in several projects, run `devkit milestone add "Release 1.0" --link web,api` at the workspace root, or `devkit milestone link "Release 1.0" web` for a milestone that exists. Each project gets its own milestone with that title. Tasks use the milestone of their own project: `devkit --project web task create "Checkout" -m "Release 1.0"`. At the workspace root, `devkit task list -m "Release 1.0"` and `devkit task flow -m "Release 1.0"` read the tasks of all linked milestones, and `devkit statistics` counts them.
