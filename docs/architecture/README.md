# DevKit architecture

The [OKF 0.3 index](groma/index.md) lists this repository’s architecture records.
Start with the [project](groma/project.md) and [system](groma/systems/devkit-md/system.md).
See [feature ownership and storage](../development/DEVELOPMENT.md#finding-the-owner-of-a-change) for implementation details.

From the checkout root, inspect a component, follow its source and check for drift.

```sh
devkit architecture view --plain
devkit architecture view core --plain
devkit architecture view src/app/devkit.ts --plain
devkit architecture lint
```

Use `devkit architecture scan` to refresh source ownership and
`devkit architecture agent-instructions` for authoring commands. In the browser,
open a task’s architecture reference to see its component. Select a task pin
on the map to return to the task.

## Storage and history

Each project has one architecture directory. DevKit recognizes `groma/`,
`.groma/` and `docs/architecture/groma/` relative to the project root.
Keep only one of them in a checkout. Existing projects need no migration.
For a new project, choose the location at initialization.

```sh
devkit architecture init "My Project" --directory docs/architecture/groma
```

Keep source paths relative to the project root and Markdown links relative
to the file containing them. Each mounted project resolves its own map.
Revision exports and comparisons read the locations in their respective Git
trees, so a comparison can span a move. To inspect the first release locally,
run `devkit architecture export site/first --revision v1.0.0` in this repository.
