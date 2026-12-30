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

Use `devkit architecture scan` to refresh source ownership. In the browser,
open a task’s architecture reference to see its component. Select a task pin
on the map to return to the task.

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
