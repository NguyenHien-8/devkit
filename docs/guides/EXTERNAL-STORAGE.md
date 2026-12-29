# External workspaces

Choose this mode to keep records on one machine across branch switches. Use
[repository-local projects](CLI-INSTRUCTIONS.md#work-with-several-projects) when
records should follow Git history. Opening a checkout alone continues to use
local discovery. Open the data workspace to use external records.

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

Run `devkit` here in an interactive terminal for the workspace overview. Press `A` to register a checkout or `X` to detach the selected project after confirmation. Use
the project key to disambiguate repeated titles. The registry in
`devkit/config.yml` mounts `projects/<key>`. That directory owns the project's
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
