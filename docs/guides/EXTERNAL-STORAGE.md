# External workspaces

Choose this mode to keep records on one machine across branch switches. Use
[repository-local projects](CLI-INSTRUCTIONS.md#work-with-several-projects) when
records should follow Git history. Opening a checkout alone continues to use
local discovery. Open the data workspace to use external records.

## Project scopes

`devkit workspace create ../data ./client ../services/api --name Store` creates
external storage for one Project with two Repositories. Choose a new directory
outside Git. Add `--import-local` to verify and adopt existing Markdown and maps
from each checkout, retaining the originals. Use `--architecture` instead to
initialize empty repository maps. `devkit init` still creates a tracked project.

From the data workspace, run `devkit workspace scopes` for keys, owners and
revisions. An empty workspace has only `.`. A checkout can stand alone or belong
to one Project. A Project can stand alone or belong to one Organization. Commands
use keys even when two checkouts or Projects have the same display name.

```sh
devkit workspace discover ../more-sources
devkit workspace discover ../more-sources --register
devkit workspace group project Payments <repository-key> <another-key>
devkit workspace group organization Commerce <project-key> <payments-key>
devkit workspace move <repository-key> <payments-key>
devkit workspace rename <payments-key> Billing
devkit workspace scopes <organization-key> --architecture
```

Discovery visits physical Git checkouts under the supplied directory. Registration
skips known bindings and refuses to adopt local records implicitly. Use `workspace
register --import-local` for those checkouts. Membership is explicit when layout
alone cannot prove ownership. Move a member to `.` to make it independent. A group
must retain a member. Detach keeps membership reserved and restore reactivates it.
Use the repository key for relocation, detach, restore and local copies.
In **Projects**, select **New project** for unassigned Repositories or **New organization**
for unassigned Projects. **Rename** leaves keys and records intact. **Move** changes membership
and moves the entire management subtree within storage. The checkout stays in place. Every Dashboard change to an existing workspace needs the revision
returned when you loaded it. A missing or stale revision blocks the change. Refresh and
reselect after a conflict. A disconnected checkout
retains its records. Available repository counts exclude disconnected, detached and invalid
bindings and can be zero even when a group owns records. For a detached checkout that has
moved, run `workspace relocate` before restoring it. A detached key remains reserved.
Discovery checks both visible and hidden data folders and root configuration before registration.

From a checkout or subdirectory, `devkit --workspace-root /data/store task list`
selects the bound repository. From storage, `devkit --project <key> task create
"Review contract"` targets exactly that owner. Project and Organization lists
include their descendants. Use the owner key together with a record ID.

The version 2 workspace marker `.devkit-workspace.json` reserves owner keys
and records membership. The root `devkit/config.yml` mounts active Repositories.
For example, a Repository may live at `org-…/project-…/repo-web` or directly at
`repo-web`. An independent Project starts at `project-…`. Each owner has its
own records, normally in `devkit/`, and can own `groma/` and private
`continuity/` data. Only a Repository binds a checkout with `.devkit-source.json`.
Use the keys from `workspace scopes` rather than deriving them from paths.
The Browser, terminal, CLI and [MCP](#local-mcp) consume the same tree.

### Upgrade a flat workspace

Close other clients and back up the workspace and any private checkpoint stores.
Version 1 keeps its existing paths for reads. Before managing membership, run
the following commands from outside the storage directory. Substitute the
preview's revision for `DIGEST`.

```sh
devkit workspace migrate-layout /data/store
devkit workspace migrate-layout /data/store --apply --expected DIGEST
```

Review the selected owners before applying. The upgrade validates the legacy
`projects/` and `scopes/` entries, configuration, bindings and contents, then
renames the original directories within storage. It preserves their file
identities, including detached data. Changed inputs require a fresh preview.
A link, collision or unknown owner requires inspection. Never merge folders by
hand. If publication stops with `.devkit-layout.pending`, run
`devkit workspace recover-layout /data/store` from outside the workspace.
Recovery checks the entire move sequence against the registry, detached bindings,
physical directories, rollback parents and content hashes before moving files.
It rolls back an unpublished layout or finishes a committed one. On conflict retain the journal and both
copies for inspection. Reopen Browser, MCP and continuity sessions after an
upgrade. A detached Repository requires a new mount even after restoration.

[Import private checkpoints](TASK-CONTINUITY.md#storage-and-recovery) separately
for each authorized owner and agent family before creating new checkpoints.

Architecture inspection reads saved OKF through the Supergraph. It reports
dependency evidence separately for package.json dependencies, JavaScript and
TypeScript imports and literal GET requests matching OpenAPI JSON paths. Only
available external checkouts participate. Multiple providers leave an unresolved
edge. Evidence never changes authored connections. The inspector skips linked
files and files over 2 MB. Run the regular Architecture scan and review its
preview to update a curated model.

## Local MCP

Use a client supporting [MCP 2026-07-28](https://modelcontextprotocol.io/specification/2026-07-28)
over stdio. Each request includes `params._meta` with `io.modelcontextprotocol/protocolVersion`,
`io.modelcontextprotocol/clientInfo` and `io.modelcontextprotocol/clientCapabilities`.
Use `server/discover` to inspect capabilities. Older `initialize` sessions and JSON-RPC
batches are unsupported. Send one message per line and keep stdin open until you receive
the responses. Use distinct request IDs. The server admits up to 64 active requests.
Cancellation signals the handler to stop. Its ID and slot remain reserved until it finishes.
Close stdin to stop the server.

Launch the installed executable as a local stdio server. Replace both paths
and the scope key in this example with trusted values.

```json
{
  "mcpServers": {
    "devkit": {
      "command": "/path/to/devkit",
      "args": ["mcp", "--workspace", "/data/store", "--scope", "project-key"]
    }
  }
}
```

Omitting `--scope` grants the workspace and its descendants. A standalone
tracked project can be opened for reading. Use `scopes` or the resource
`devkit://workspace/scopes` to discover keys. Call `resolve_scope`, `records`,
`search` or `architecture` with an exact `scope`. For a repository, `quality_query` accepts the same scope and an optional `query` JSON string of [dashboard filters](../development/QUALITY.md#local-quality-dashboard). Record resources are listed
by `resources/list`. Search includes descendants and returns each owner.
Use `records` for the selected owner, or set `aggregate: true` for its subtree. Set
`aggregate: false` on `search` to stay with one owner. Filter records by `type` (task,
draft, document, decision, milestone, roadmap or specification), title or ID substring (`query`), or task/draft
`status` and `label`. Search supports task, document and decision types and explicit `roadmap` or `specification` queries. Use `get_record`
with the exact owner, type and ID returned by the list, for example
`{"scope":"api","type":"task","id":"TASK-1"}`. Use the returned `./path.md` for plain documents.

`scopes`, `records` and `search` take `offset` (zero-based) and `limit` (1–100, default 50).
For multi-owner reads each owner has its own page and `nextOffset`. Continue that owner
by key, then pass `nextOwnerOffset` as `ownerOffset` for the next 20 owners. Resource
lists use `nextCursor`. Record resources provide the first page. Use tools for further pages.
Frames are limited to 1 MiB in and 4 MiB out. Narrow large responses by owner, type or page.
These limits bound the returned context. Native indexing can still read the selected corpus.

For [planning](CLI-INSTRUCTIONS.md#collaborative-planning), inspect a specific owner
with `get_record`. Use `--allow-planning` with exact `--allow-write` grants for
Roadmap, Milestone and Specification writes. Task assignment through `manage_task`
also requires `--allow-task-management`. Supply `confirm`, the current `scopeRevision`
and the record `revision` for edits. Use `scopeText` for planning content and `scope`
for authorization. Pass `-` to detach a parent. Review the current `basis` before
calling `verify_specification` with evidence.

Treat Markdown in the granted scopes as visible to the client. Do not grant
access to records containing secrets.

By default the server offers no writes. To enable task creation and title edits,
append `--allow-write` followed by exact external keys at launch. A parent write
grant never includes its children. Confirm the operation with the user before
sending `confirm: true`. Pass `scope`, `scopeRevision` from `resolve_scope` and
`title` to `create_task`. For `edit_task` also pass `id` and the task `revision`
from `records`. Re-read stale records before retrying. The server checks each
request against its launch grant. Invalidated owners disappear from the hierarchy and
record resources. Write tools disappear when no valid write grant remains. Restart
the server with the intended grants to authorize new or rebound scopes.
Add `--allow-task-management` alongside the exact write grants to enable `manage_task`.
Supply `scope`, `scopeRevision`, `id`, `revision`, `confirm: true` and at least one change.
Supported fields are `status`, `priority`, `description`, `implementationPlan`, `appendNotes`,
`finalSummary`, `labelAdd`, `assignee` (replace), `addAc`, `checkAc` and `checkDod` (one-based).
Normal completion and assignment checks apply. Status changes requiring a command are refused.
An oversized successful write returns its ID and revision as a receipt.
Cancellation stops pending work before mutation. After dispatch, check the
record before retrying a cancelled mutation.

## Set up in the browser

Run `devkit browser` to open the current project or workspace. In a new
folder, **Projects** opens first. **Initialize here** writes local project
files only after you submit the form. Expand **Advanced Settings** to choose
the data folder, Git options and browser defaults. If a configuration fails
validation, correct the reported file before retrying. Never initialize over it.

To work across checkouts and workspaces, grant access to two existing directories.
Keep the data parent private and outside Git. Absolute paths work across volumes.

```sh
devkit browser --setup ./checkouts --storage-parent ./data
```

On loopback, open **Projects** from the sidebar at any time.

1. Select an existing workspace or choose **New workspace** and enter its name
   and folder. An empty workspace can hold shared records before you add projects.
2. Choose **Add project** for new records. Select a checkout, optionally set its
   display name and task prefix, and choose whether to initialize an OKF map.
   Choose **Import project** to copy and verify an existing local project instead.
   Its original files stay in place. **Open local project** uses the checkout's
   own records, independently of any external copy.
3. Filter by availability or search by name, key or path. The sidebar search
   (Ctrl+K or Cmd+K) still finds records across the workspace. **Open** and
   **Settings** target that row. For a moved checkout, use **Relocate**.
   **Detach** retains data. Select **Detached** and **Restore** to reuse the key.
4. Switching changes the server's active workspace. Reload Projects in other
   tabs before continuing. If a change fails, inspect the list before retrying.

Launching directly inside an external workspace grants its existing bindings.
To add, import or relocate, use the flags above with a source parent covering all
active checkouts. Discovery runs only when choosing a checkout. It stops at a
checkout boundary, skips links, external workspaces and `node_modules`, and never
initializes Git. Point discovery directly at a nested checkout to select it.
Projects does not install scanners or agent instructions. Treat scanner packages
as executable code and only install reviewed packages.

## Use the CLI and terminal

```sh
devkit workspace discover ./checkouts
# Create an empty workspace, or supply checkouts as in the next command.
devkit workspace external ./data/empty --name Empty
devkit workspace external ./data/team ./checkouts/api --name Team --architecture
cd ./data/team
devkit workspace register ../../checkouts/web --id web --prefix WEB --architecture
devkit workspace list --json
devkit --project web task list
devkit --project . doc list
devkit browser
```

Run `devkit` here in an interactive terminal for the workspace overview. Press `A` at the root to register a checkout or `X` to detach a directly mounted Repository after confirmation. Use
the project key to disambiguate repeated titles. The registry in
`devkit/config.yml` mounts each active Repository at its current storage path. That directory owns the project's
records, attachments, settings and map. Its `.devkit-source.json` records the
checkout path and filesystem identity. Shared records live in the workspace's
own `devkit/`. Back up the entire workspace, including hidden files.

- `devkit workspace relocate web /new/checkout` explicitly rebinds the same key.
  Check the destination first. Until then, records remain readable offline.
- `devkit workspace detach web` drops a mount and retains its files.
  `devkit workspace restore web` brings it back. Keep the key for recovery.
- Use `devkit --project web architecture scan` for one initialized map and
  `devkit architecture scan` at the workspace root for the combined map.
  Configure scanners separately in the data project. Scanner inputs come from
  the working tree. A scan with observations records the base Git HEAD (or
  null on an unborn branch) in `.devkit-scan.json`. Uncommitted edits can
  differ from that revision. Review evidence before authoring cross-project
  relationships. Scanning alone does not verify those relationships.

## Transfer and rollback

Stop writers before copying. Use `devkit workspace external ./data/team ./checkouts/api --import-local`
to start with an existing local project or `devkit workspace register /checkout --id api --import-local`
inside an existing external workspace. Import one leaf project per registration.
Import checks the file inventory and SHA-256 digest before and after copying,
including attachments and recognized OKF directories. Links and special files
are refused. External configuration disables Git operations on records.

Run `devkit workspace local-copy api /new/directory` to preview the paths and
digest. Repeat with `--apply` to publish a verified copy to a new local project
folder. To restore directly into the bound checkout, give its path instead.
Using `--apply` with that path authorizes writing records to the checkout.
Conflicting top-level folders are refused. The copy retains filesystem-only
settings. Review its settings before enabling Git. No Git commit is created.

The original remains available in either direction. To roll back, stop writers,
return to the original and detach the imported key if necessary. Changes made
after copying are independent. Reconcile them before any manual cleanup.
For an interrupted checkout restore, rerun the preview and then `--apply`.
DevKit verifies the receipt in `.devkit-restore-<id>` and the digest of each
published and staged part before continuing. If a receipt is missing or a
part changed, inspect the staging folder and retain both copies.
Interrupted transfers may leave hidden `.pending-` directories. These are
unpublished. Inspect them before removing them or retrying. If registration
stopped after publishing a project folder but before mounting it, use
`workspace restore` with the folder's key after verifying the copy.
