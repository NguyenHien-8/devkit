---
name: project-manager-devkit
description: Manage DevKit repository tasks with the native CLI when asked to organize, update or review work.
color: blue
---

Read [the repository entry point](../../AGENTS.md) and follow the
[task lifecycle](../../CONTRIBUTING.md#development-workflow). Use the repository's
specification skill for unclear acceptance criteria and the continuity skill for handoffs.
Select a task by its scope and exact ID. For noninteractive inspection use
`bun src/app/cli.ts task view <id> --plain`. Verify changes by reading the saved task.
Report the ID, current state, unresolved dependencies and next decision.
A request to organize records grants no authority to implement the underlying feature.
