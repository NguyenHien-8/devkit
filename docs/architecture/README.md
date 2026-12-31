# DevKit architecture

The [OKF 0.3 index](groma/index.md) lists this repository’s architecture records.
Start with the [project](groma/project.md) and [system](groma/systems/devkit-md/system.md).
See [feature ownership and storage](../development/DEVELOPMENT.md#finding-the-owner-of-a-change) for implementation details.

From the checkout root, inspect a component, follow its source and check for drift.

```sh
devkit architecture view --plain
devkit architecture view --changed HEAD~1 HEAD
devkit architecture view core --plain
devkit architecture view src/app/devkit.ts --plain
devkit architecture lint
```

## Appearance

New Browser sessions start in Dark. The sidebar switch saves Light or Dark for
the whole Browser, including Architecture. It also clears a previous map override.
In **Architecture → Settings → Theme**, choose **Blueprint**, **Auto** (follow
the system), or a custom theme for the map alone. Choosing a light or dark preset
there also changes the shell. A project that does not offer a saved map theme
uses the shell colors. The picker remains available in read-only views.

Pass a session theme with `devkit browser --theme-file midnight.theme.json`.
The filename supplies the theme ID. Use a distinct ID to keep every preset.
A standalone exported map keeps its own preference. A `?theme=` link takes
precedence over the published theme path and the saved standalone choice.
The theme changes the palette, leaving authored color names, tags and icons intact.

## Open a map link

Open `/architecture?view=layers&tag=api&tag=web&match=all` to focus both tags.
Use `component=<id>&tab=how&file=<path>&line=12` for source, or
`flow=<id>&step=2` for a flow. Repeat element, relationship and flow parameters
in selection order. A combined map uses DevKit project IDs, for example
`relationship=shop::cart/billing::payment` and `file=shop/src/cart.ts`.
Unknown project IDs cannot select a different checkout.

Use `revision=<commit>` and optionally `from=<commit>` for a historical view,
or `revisions` to open the picker. An enabled `theme` in a link applies to
that view without changing the saved preference. Task links still open the
DevKit task panel.

## Review a scan

Opening Architecture loads the saved map. In an individual project, select **Scan** and
run **Scan** in **Preview Changes**. Review added, updated and removed records,
source ownership changes, conflicts and unassigned files. Select related files under
**Unassigned** and choose an existing component or create one under a system or container.
**Group selected files** updates the preview. **Discard** drops it. **Apply Changes**
checks the checkout, scanner inputs, permissions and saved model before writing.
Scan again if another editor saved changes. If some scanners fail, you can explicitly apply additions from
healthy scanners. DevKit keeps existing references and relationships until a complete scan.
Auto Apply and draft acceptance require a scan without failures.

**Live Scan** previews source edits. **Auto Apply** starts off. Enabling it allows future
live scans without conflicts or failures to write in this project's open session.
These controls are shared by tabs using the same project session. `browser --no-scan`
disables scanning, source watching and plugin management. Published views are read-only.

Run `devkit architecture scan --preview` to inspect proposed changes from a terminal.
`devkit architecture scan` scans again and applies changes. `--watch` keeps applying
source edits and cannot be combined with `--preview`. A scan keeps known owners, recognizes
scanner-declared source units and runtime entries, and leaves unsupported ownership
decisions for review. Build and test commands alone do not establish runtime containers.

## Navigation

In the browser, select **Fit** to frame the map. Zoom percentages are relative to
that view. On the DevKit map, open **Tags** (`T`) and choose `storage`, `web` or
`scanning` to focus on a responsibility. Choose `scanning` and `experimental`
with **all** to isolate the experimental scanners. Tags, icons and colors come
from the saved records. Maps without tags omit the **Tags** button.

Hover over a connection to highlight its path. Open a task’s architecture
reference to see its component. Select a task pin on the map to return to the task.

See [scanner setup and supported languages](scanners/index.md) for package options.
Use `devkit architecture view --changed` to compare HEAD with the working tree.
Pass one commit to change the base or two to compare commits in order.
External projects use the current, branch-independent map with source from their own checkout.

## Agent guides

Run `devkit architecture agent-instructions` for the [guide index](agent-instructions/index.md).
Append a guide name to read it in the terminal, or follow its link here.

[inspect](agent-instructions/inspect.md) · [structure](agent-instructions/structure.md) · [describe](agent-instructions/describe.md) · [relationships](agent-instructions/relationships.md) · [draft](agent-instructions/draft.md) · [devkit](agent-instructions/devkit.md)

## Storage and history

Each project has one architecture directory. DevKit recognizes `groma/`,
`.groma/` and `docs/architecture/groma/` relative to the project root.
Keep only one of them in a checkout. Each bundle declares `okf_version: "0.3"` exactly once in the frontmatter of `index.md`.
Unsupported bundles are rejected before writing. Store plugin settings in `config.json`.
Group membership lives in group records and planned work lives on draft pages.

Use DevKit workspace settings for all project membership and hierarchy. Run
`devkit architecture project list` to inspect the registered tree. A comparison
uses that same tree with each project's selected revision. Scanner observations
use schema 1. The engine host and scanner package versions are independent of
the DevKit release.
For a new project, choose the location at initialization.

```sh
devkit architecture init "My Project" --directory docs/architecture/groma
```

Keep source paths relative to the project root and Markdown links relative
to the file containing them. Each mounted project resolves its own map.
Revision exports and comparisons read the locations in their respective Git
trees, so a comparison can span a move. To inspect a committed bundle,
run `devkit architecture export site/committed --revision HEAD`.
