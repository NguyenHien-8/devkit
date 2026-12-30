---
type: Groma Flow
title: Create a task with a free ID
tags:
  - tasks
  - storage
groma:
  id: create-a-task-with-a-free-id
---

Several agents can create tasks at the same time, each in its own worktree. Core takes a lock that all worktrees of the repository share, then collects the IDs already used in every checkout and on every branch before it picks the next number. A task that exists only on another branch therefore keeps its ID.

## Steps

| From | To | Action |
| --- | --- | --- |
| [AI coding agent](../actors/ai-coding-agent.md "ai-coding-agent") | [Commands](../systems/devkit-md/containers/devkit-cli/components/commands.md "commands") | Runs devkit task create |
| [Commands](../systems/devkit-md/containers/devkit-cli/components/commands.md "commands") | [Core](../systems/devkit-md/containers/devkit-cli/components/core.md "core") | Asks for a new task |
| [Core](../systems/devkit-md/containers/devkit-cli/components/core.md "core") | [File storage](../systems/devkit-md/containers/devkit-cli/components/file-storage.md "file-storage") | Takes the shared create lock |
| [Core](../systems/devkit-md/containers/devkit-cli/components/core.md "core") | [Task identity](../systems/devkit-md/containers/devkit-cli/components/task-identity.md "task-identity") | Asks for the next free ID |
| [Task identity](../systems/devkit-md/containers/devkit-cli/components/task-identity.md "task-identity") | [File storage](../systems/devkit-md/containers/devkit-cli/components/file-storage.md "file-storage") | Reads the IDs in the checkouts |
| [Task identity](../systems/devkit-md/containers/devkit-cli/components/task-identity.md "task-identity") | [Cross-branch loading](../systems/devkit-md/containers/devkit-cli/components/cross-branch-loading.md "cross-branch-loading") | Reads the IDs on all branches |
| [Cross-branch loading](../systems/devkit-md/containers/devkit-cli/components/cross-branch-loading.md "cross-branch-loading") | [Git operations](../systems/devkit-md/containers/devkit-cli/components/git-operations.md "git-operations") | Lists the task files of each branch |
| [Git operations](../systems/devkit-md/containers/devkit-cli/components/git-operations.md "git-operations") | [Git](../externals/git.md "git") | Runs git |
| [Core](../systems/devkit-md/containers/devkit-cli/components/core.md "core") | [File storage](../systems/devkit-md/containers/devkit-cli/components/file-storage.md "file-storage") | Saves the task, then releases the lock |
| [File storage](../systems/devkit-md/containers/devkit-cli/components/file-storage.md "file-storage") | [devkit/ folder](../externals/devkit-folder.md "devkit-folder") | Writes the Markdown file |
