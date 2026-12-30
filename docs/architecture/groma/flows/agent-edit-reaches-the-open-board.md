---
type: Groma Flow
title: Agent edit reaches the open board
tags:
  - agents
  - tasks
  - web
groma:
  id: agent-edit-reaches-the-open-board
---

An agent edits a task from the command line while a developer has `devkit browser` open. The CLI process writes the Markdown file and exits; the separate web server process notices the change through its file watchers, tells the browser over WebSocket, and the browser refetches and updates the board in place. The two processes never talk to each other directly: the devkit folder is the hand-off.

## Steps

| From | To | Action |
| --- | --- | --- |
| [AI coding agent](../actors/ai-coding-agent.md) | [Commands](../systems/devkit-md/containers/devkit-cli/components/commands.md "commands") | Runs devkit task edit |
| [Commands](../systems/devkit-md/containers/devkit-cli/components/commands.md "commands") | [Core](../systems/devkit-md/containers/devkit-cli/components/core.md "core") | Applies the edit |
| [Core](../systems/devkit-md/containers/devkit-cli/components/core.md "core") | [File storage](../systems/devkit-md/containers/devkit-cli/components/file-storage.md "file-storage") | Saves the task |
| [File storage](../systems/devkit-md/containers/devkit-cli/components/file-storage.md "file-storage") | [devkit/ folder](../externals/devkit-folder.md "devkit-folder") | Rewrites the Markdown file |
| [Content store](../systems/devkit-md/containers/devkit-cli/components/content-store.md "content-store") | [devkit/ folder](../externals/devkit-folder.md "devkit-folder") | Notices the change in the web server process |
| [Content store](../systems/devkit-md/containers/devkit-cli/components/content-store.md "content-store") | [Web server](../systems/devkit-md/containers/devkit-cli/components/web-server.md "web-server") | Reports the changed task |
| [Web server](../systems/devkit-md/containers/devkit-cli/components/web-server.md "web-server") | [App shell](../systems/devkit-md/containers/web-ui/components/app-shell.md "app-shell") | Pushes tasks-updated |
| [App shell](../systems/devkit-md/containers/web-ui/components/app-shell.md "app-shell") | [API client](../systems/devkit-md/containers/web-ui/components/api-client.md "api-client") | Refetches tasks |
| [API client](../systems/devkit-md/containers/web-ui/components/api-client.md "api-client") | [Web server](../systems/devkit-md/containers/devkit-cli/components/web-server.md "web-server") | Requests the fresh list |
