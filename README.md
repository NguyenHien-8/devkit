<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset=".github/assets/devkit-lockup-dark.svg">
    <source media="(prefers-color-scheme: light)" srcset=".github/assets/devkit-lockup-light.svg">
    <img src=".github/assets/devkit-lockup-light.svg" alt="DevKit" width="300">
  </picture>
</p>

<p align="center">
  <strong>Markdown-native Task Manager &amp; Kanban board for any Git repository.</strong><br>
  AI agents write the code. You review the tasks: before, during, and after.
</p>

<p align="center">
  <a href="LICENSE"><img src="https://img.shields.io/github/license/NguyenHien-8/devkit" alt="AGPL-3.0 license"></a>
  <a href="https://github.com/NguyenHien-8/devkit/releases"><img src="https://img.shields.io/github/v/release/NguyenHien-8/devkit" alt="Release"></a>
  <a href="https://github.com/NguyenHien-8/devkit"><img src="https://img.shields.io/github/repo-size/NguyenHien-8/devkit" alt="repo size"></a>
  <a href="https://github.com/NguyenHien-8/devkit/actions"><img src="https://img.shields.io/github/actions/workflow/status/NguyenHien-8/devkit/ci.yml" alt="CI"></a>
  <a href="https://codecov.io/gh/NguyenHien-8/devkit"><img src="https://codecov.io/gh/NguyenHien-8/devkit/branch/main/graph/badge.svg" alt="Coverage"></a>
</p>

<p align="center">
  <a href="https://nguyenhien-8.github.io/devkit/devkit/"><img src=".github/assets/explore-live-devkit.svg" alt="Explore the live board" width="244" height="48"></a>
</p>

DevKit turns any repo or multi-repo workspace into a **self-contained project board** backed by plain Markdown files in Git. Every task, plan, decision, and doc lives next to your code and stays easy to read for you, your team, and any coding agent.

> [!NOTE]
> DevKit is free, AGPL-3.0-licensed, and runs 100% locally with no server, account, or telemetry. Remote Git sync is optional, and **you can use DevKit completely without AI**.

## Why DevKit in the AI era

AI agents can write more code in an hour than you can carefully review in a day. The bottleneck is no longer writing code; it is your attention. You cannot properly review 15,000 generated lines at once, but you can read a short list of task specs with acceptance criteria before any code exists, and fix a misunderstanding while it is still one sentence instead of a rebuilt feature.

For task-based work, you can use **three review checkpoints**.

1. **Review the spec.** Break an idea into small tasks with clear descriptions, acceptance criteria, and milestones before any code is written.
2. **Review the plan.** The agent reads your codebase, writes an implementation plan in the task, and asks clarifying questions in **Waiting for you** before coding.
3. **Review the code.** Compare a focused diff with the agreed outcome and check the verification results.

Afterwards, finished tasks stay in Git as a history of what was built and why. See [DevKit's own task records](devkit/tasks) for examples.

---

## What you get

- <img src=".github/assets/features/inbox.svg" width="20" height="20" alt=""> **Waiting for you inbox.** Agent questions (`devkit task ask`), proposed decisions, and drafts show up in one review queue. Turn any answered question into an ADR with `devkit task promote-answer`.
- <img src=".github/assets/features/flow.svg" width="20" height="20" alt=""> **Dependency Flow & Ready filter.** View open tasks in dependency order in the Web UI (**Tasks &rarr; Flow**), TUI (`V`), or CLI (`devkit task flow`) to see what is ready now and what finishing a task unblocks.
- <img src=".github/assets/features/workspaces.svg" width="20" height="20" alt=""> **Multi-repo workspaces.** Add child repos in `devkit.config.yml` (or run `devkit workspace add`) for one combined Overview, cross-repo **All tasks**, and `--project` filtering.
- <img src=".github/assets/features/architecture.svg" width="20" height="20" alt=""> **Embedded DevKit architecture map.** View a live C4 map directly inside the Web UI sidebar with two-way links between tasks and the code components they touch.
- <img src=".github/assets/features/tui.svg" width="20" height="20" alt=""> **Terminal Kanban & 9-tab TUI.** Run `devkit board` or `devkit` for a keyboard-first terminal interface with Overview, Kanban, Tasks, Milestones, Drafts, Docs, ADRs, Statistics, and Settings.
- <img src=".github/assets/features/statistics.svg" width="20" height="20" alt=""> **Statistics & 11 UI languages.** Track project health, bottlenecks, and open-task breakdowns in Light or Dark mode across EN, VI, ES, FR, DE, PT-BR, IT, JA, ZH-CN, KO, and TR.
- <img src=".github/assets/features/markdown.svg" width="20" height="20" alt=""> **CLI & JSON output.** Humans, scripts, and agents share one CLI with `--json` output, live `--watch` updates, unchecked-item protection (`--force`), and separate `completed/` and `archive/` folders.
- <img src=".github/assets/features/local.svg" width="20" height="20" alt=""> **Static HTML export & zero lock-in.** Export a standalone read-only website with `devkit browser export`. Everything stays plain YAML-frontmatter Markdown in Git (or `--no-git`).

---

## One project, three ways to work

### Web UI

Run `devkit browser` for the full browser interface: **Waiting for you** inbox, Kanban board with drag-and-drop and milestone lanes, **Flow** view for task dependencies, task side panels with shareable links (`/board?label=bug&task=TASK-42`), Docs & ADRs with Mermaid diagrams, and Light/Dark mode.

### Terminal Kanban & 9-tab TUI

Stay in your shell with `devkit board` (or `devkit`). Use the arrow keys to select a task, `Enter` to open its details, `M` to move it, and `E` to edit it. Press `P` to filter by priority, `G` for milestone lanes, or `V` for Flow. With milestone lanes on, `M` can also move a task to another milestone. Switch tabs with `Tab` or `1`-`9`, change workspace projects with `R`, and press `Ctrl+G` inside a task to view linked architecture. In a workspace, `devkit` starts on the Overview and `devkit board` shows the tasks of all projects on one read-only board, where `Enter` opens a task in its own project.

### CLI & JSON

Every interactive action maps directly to simple CLI commands with clean `--json` output for scripts and agents:

```bash
# Create tasks and ask clarifying questions
devkit task create "Add coupon preview" --priority high --ac "Validates code live" --ac "Shows discount breakdown"
devkit task ask BACK-42 "Should invalid promo codes clear when cart quantity changes?"
devkit task answer BACK-42 1 "Keep code visible with an inline warning."
devkit task promote-answer BACK-42 1

# Check execution order and read structured JSON
devkit task flow
devkit task list --ready --json | jq '.tasks[].id'
devkit task list --json --watch
```

Use `--json` with `task list`, `task flow`, `task view` (and `task <id>`), `draft list`, `milestone list`, `decision list`, `doc search`, `search`, and `workspace list`. Adding `--watch` to `task list --json` prints the full list first, then sends updated JSON whenever files change.

---

## Get started

### 1. Install

Download the DevKit executable for your OS and CPU from [GitHub Releases](https://github.com/NguyenHien-8/devkit/releases).
Download `DEVKIT-NOTICES.txt` for third-party terms and the exact source revision.
The same release provides `DEVKIT-RELINK.tar.gz` for rebuilding Bun with modified JavaScriptCore or TinyCC.
Verify downloads against the release's `SHA256SUMS` file. Rename the executable to `devkit` (Windows uses `devkit.exe`),
make it executable with `chmod +x devkit` on Linux or macOS, and put it on your `PATH`.

You can also [build from source](docs/development/DEVELOPMENT.md) with `bun install --linker=isolated` and `bun run build`.
The executable is in `dist/`. On macOS, choose `devkit-bun-darwin-arm64` for Apple Silicon or `devkit-bun-darwin-x64` for Intel. For [Nix](docs/development/DEVELOPMENT.md#nix-packaging), try `nix run github:NguyenHien-8/devkit#devkit -- --version`.

Run `devkit --version` to check the installed version. DevKit 1.1.0 tracks the project data format separately.

### 2. Initialize

```bash
# Interactive setup in any Git repository
devkit init "My Awesome Project"

# Or open the Web UI in a new folder to set it up visually
devkit browser

# Or create a local folder project without Git
devkit init "Personal Planning" --no-git
```

For an existing project, [check the supported data schema](docs/guides/CLI-INSTRUCTIONS.md#opening-an-existing-project) before the first project command. Then run `devkit init` to install any missing agent instructions. It asks before adding a DevKit section to `AGENTS.md` and an existing `CLAUDE.md`. Scripted runs install by default. Use `--no-agent-instructions` to skip new sections.

DevKit refreshes outdated sections when you open the terminal or web interface, and on `devkit init`. If you manage your own instructions, you can remove the section. Only `devkit init` can add it back. Humans can run `devkit instructions` to read the built-in guides.

Everything is stored as plain YAML-frontmatter Markdown in `devkit/`, `.devkit/`, or any custom folder set in `devkit.config.yml`. New projects start with `TASK-1` by default. Run `devkit init "My Project" --defaults --task-prefix DEV` to start with `DEV-1`. This repository keeps its existing `BACK-` IDs so links remain valid.

### 3. Launch Web UI or Terminal Kanban

```bash
devkit browser             # Starts local Web UI on 127.0.0.1 (auto-opens browser)
devkit browser --port 8080 # Custom port (--no-open keeps browser closed)
devkit board               # Opens the Terminal Kanban board
```

To keep the Web UI running automatically in the background, see [Running DevKit as a Service](devkit/docs/doc-003%20-%20Running-DevKit-Browser-as-a-Service.md).

---

## Working with AI agents

DevKit works out of the box with Claude Code, Codex, Cursor, Kiro, Gemini CLI, GitHub Copilot, and any CLI-capable coding agent using **spec-driven AI development**.

Here is one example of a task-based workflow with an explicit plan review.

1. **Break down the idea (Review checkpoint #1):** ask your agent to split the feature into small tasks with clear descriptions and acceptance criteria, then review them before any code is written.
   > *"Add a search feature across tasks, docs, and decisions. Break this into small DevKit tasks."*
2. **Plan one task at a time (Review checkpoint #2).** Ask for a plan review when you want to steer the approach before implementation.
   > *"Work on BACK-10 only. Read the codebase, ask any clarifying questions with `devkit task ask`, and write an implementation plan in the task. Wait for my approval before coding."*
3. **Implement and verify (Review checkpoint #3):** once approved, let the agent implement, check off acceptance criteria, and write a final summary.

Moving a task to Done with unchecked acceptance criteria or Definition of Done items requires `--force`, so tasks are not closed by mistake. During cleanup, `devkit task archive` (or `devkit cleanup`) moves finished tasks to `devkit/completed/` (`devkit task list --completed`) and canceled or duplicate tasks to `devkit/archive/tasks/`. Both keep their IDs and dependency links, stay readable with `devkit task view`, and can be restored with `devkit task restore`. `devkit task delete` removes an archived unfinished task directly and requires `--force` for completed tasks.

---

## Multi-repo workspaces

Use [Project scopes](docs/guides/EXTERNAL-STORAGE.md#project-scopes) to group checkouts and share records across a Project or Organization. Connect a [local MCP client](docs/guides/EXTERNAL-STORAGE.md#local-mcp) with read-only access by default.

Choose [external storage](docs/guides/EXTERNAL-STORAGE.md) to keep a workspace and
its projects outside source control. Start `devkit browser --setup ./checkouts --storage-parent ./data`
with two existing directories. In **Projects**, create an empty workspace or open an
existing one, then add checkouts or import verified copies of local projects.
Run `devkit browser` in an unconfigured folder to initialize a local project from the same page.
Repository-local workspaces continue to use the following setup.

List relative repo paths under `projects` in `devkit.config.yml` (or `devkit/config.yml`), or run `devkit workspace add ./services/api ./apps/web`, to turn any folder into a **workspace**:

```yaml
project_name: "Orbit Cloud"
projects:
  - ./commerce
  - ./platform
  - ./analytics-pipeline
```

Opening the workspace finds nested repos automatically and gives you:

- **Workspace Overview:** one cross-repo **Waiting for you** inbox for all agent questions, proposed decisions, and drafts, plus per-project summaries.
- **All tasks:** every repo in one List, on one Board with merged status columns where you can drag a task to another status in its own project, or in a Flow that keeps each project's dependency order, all with shared filters (`devkit task flow --json` returns a plan for each project).
- **Shared milestones:** plan a release across repos with `devkit milestone add "Release 1.0" --link commerce,platform`. Each linked repo gets its own milestone, and the workspace shows the progress of the whole release and of each repo.
- **Switch projects anytime:** jump into any child repo from the Web sidebar, press `R` in the TUI, or target a repo from the CLI with `--project <key>` (`devkit workspace list` lists project keys; `--project .` targets workspace-root records).
- **Shared Docs & ADRs:** promote a repo decision to workspace scope with `devkit decision promote decision-1 --project api` or move it back with `devkit decision demote <id>`.

---

<a id="groma-md"></a>

## DevKit Architecture

DevKit stores a C4 map as OKF 0.3 Markdown in Git. Its embedded Architecture Engine shares project, workspace and task context with the CLI and browser.

- **Tasks pinned to components:** link any task to a planned or existing component with `devkit task edit TASK-1 --add-ref checkout-form` to see where the work lands.
- **Two-way navigation in the Web UI:** click an architecture reference in a task to jump to that component in the **Architecture** tab, and click any task pin on the map to open its task side panel.
- **See where each agent is working:** when several agents run in parallel, the map shows which part of the system each task touches.
- **Still plain Markdown:** both tools run locally, need no account, and save everything in Git.

Use the same executable for tasks and architecture. Select scanners during setup.

```sh
devkit architecture init
devkit architecture scan
devkit architecture view --plain
devkit browser
```

**[Explore DevKit's own architecture live](https://nguyenhien-8.github.io/devkit/devkit/#/architecture)**

---

## Publish a read-only snapshot

Export a standalone static site for GitHub Pages, GitLab Pages, or any static host:

```bash
devkit browser export public/devkit
devkit browser export public/devkit --tasks --docs
devkit browser export public/devkit --tasks --decisions
devkit browser export public/devkit --decisions
```

With no flags, the export includes tasks, docs, and decisions from configured branches and worktrees plus milestones from the current checkout. Pass any mix of `--tasks`, `--docs`, `--decisions`, and `--milestones` to limit what is published (board, list, Flow, and statistics belong to `--tasks`). Active drafts require `--drafts`. Archived items are skipped, while dependencies on archived tasks keep their ID and status.

For publication, use [a committed snapshot](docs/guides/CLI-INSTRUCTIONS.md#browser-static-export) with `--revision <full-commit-sha>`. The reviewer’s Projects page lists the root and any registered projects explicitly selected with `--include-project`. A preview without a revision can include uncommitted changes.

Anyone with access to the published site can read every exported record, including plans, notes, and comments, so check the output before sharing it publicly.

---

<a id="-configuration"></a>

## Configuration

DevKit works out of the box with zero configuration. Settings merge from CLI flags, then the project config (`devkit.config.yml`, `devkit/config.yml`, or `.devkit/config.yml`), then built-in defaults. Run `devkit config` with no arguments to launch the interactive settings wizard.

### Working across branches

The CLI, TUI, and Web UI read the same records across branches and linked Git worktrees:

| Setting | Default | Effect |
| --- | --- | --- |
| `checkActiveBranches` | `true` | Include local branches and uncommitted changes from linked Git worktrees. Set to `false` to show only the current checkout. A few edits [still check other local branches](docs/guides/CLI-INSTRUCTIONS.md#branch-visibility-and-concurrent-edits). |
| `activeBranchDays` | `0` | Include all branch tips. A positive number limits older branches while keeping open worktrees visible. |
| `remoteOperations` | `true` | Include fetched `origin` branches when branch checks are on. Set to `false` for strictly local operation. |

Status, assignees, and labels track their own update times so edits on different branches merge cleanly. See [branch visibility and concurrent edits](docs/guides/CLI-INSTRUCTIONS.md#branch-visibility-and-concurrent-edits) for takeover confirmations (`--take-over`) and locking rules.

### Definition of Done defaults

Set reusable project-wide DoD checks via `devkit config`, Web UI (**Settings &rarr; Definition of Done Defaults**), or `devkit.config.yml`:

```yaml
definition_of_done:
  - Tests pass
  - Documentation updated
  - No regressions introduced
```

Every new task inherits these checks by default (add more with `--dod` or skip defaults with `--no-dod-defaults`).

### Documentation & guides

Use the [documentation index](docs/README.md) for the CLI, configuration,
[architecture map](docs/architecture/README.md) and contributor guides.
See [release history](CHANGELOG.md) for changes by major version.

## Contributing and attribution

Submit external reports and proposals through [GitHub Issues](https://github.com/NguyenHien-8/devkit/issues).
For work on DevKit itself, [Task-based Development](CONTRIBUTING.md#development-workflow) is required.
Follow the [verification rules](docs/development/rules/verification.md) and [delivery on main](CONTRIBUTING.md#git-workflow).
Other projects choose their own workflow and task prefix.

## License

DevKit is distributed under the [GNU Affero General Public License v3.0](LICENSE).
See [third-party notices and source instructions](.github/license/README.md).
Published [Browser](https://nguyenhien-8.github.io/devkit/devkit/DEVKIT-NOTICES.txt) and
[Architecture](https://nguyenhien-8.github.io/devkit/architecture/auto/DEVKIT-NOTICES.txt)
sites link to their own revision. Nix installs the same information in `share/doc/devkit/`.
