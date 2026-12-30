---
type: Groma Flow
title: Save a task edit in the browser
tags:
  - tasks
  - web
groma:
  id: save-a-task-edit-in-the-browser
---

A developer changes a task in the web UI. The page sends only the changed fields and the version it loaded, so the server can refuse the save when the file changed in the meantime. Core writes the Markdown file, and the change notice goes to every open page, not only to the one that saved.

## Steps

| From | To | Action |
| --- | --- | --- |
| [Developer](../actors/developer.md "developer") | [App shell](../systems/devkit-md/containers/web-ui/components/app-shell.md "app-shell") | Opens a task |
| [App shell](../systems/devkit-md/containers/web-ui/components/app-shell.md "app-shell") | [Task details](../systems/devkit-md/containers/web-ui/components/task-details.md "task-details") | Shows it in the panel or on its page |
| [Task details](../systems/devkit-md/containers/web-ui/components/task-details.md "task-details") | [API client](../systems/devkit-md/containers/web-ui/components/api-client.md "api-client") | Sends the changed fields |
| [API client](../systems/devkit-md/containers/web-ui/components/api-client.md "api-client") | [Web server](../systems/devkit-md/containers/devkit-cli/components/web-server.md "web-server") | Calls the task endpoint |
| [Web server](../systems/devkit-md/containers/devkit-cli/components/web-server.md "web-server") | [Task lifecycle](../systems/devkit-md/containers/devkit-cli/components/task-lifecycle.md "task-lifecycle") | Checks the fields |
| [Web server](../systems/devkit-md/containers/devkit-cli/components/web-server.md "web-server") | [Core](../systems/devkit-md/containers/devkit-cli/components/core.md "core") | Asks for the edit |
| [Core](../systems/devkit-md/containers/devkit-cli/components/core.md "core") | [Task lifecycle](../systems/devkit-md/containers/devkit-cli/components/task-lifecycle.md "task-lifecycle") | Records a status or checkbox change |
| [Core](../systems/devkit-md/containers/devkit-cli/components/core.md "core") | [File storage](../systems/devkit-md/containers/devkit-cli/components/file-storage.md "file-storage") | Saves the task under its lock |
| [File storage](../systems/devkit-md/containers/devkit-cli/components/file-storage.md "file-storage") | [devkit/ folder](../externals/devkit-folder.md "devkit-folder") | Rewrites the Markdown file |
| [Core](../systems/devkit-md/containers/devkit-cli/components/core.md "core") | [Git operations](../systems/devkit-md/containers/devkit-cli/components/git-operations.md "git-operations") | Commits when autoCommit is on |
| [Core](../systems/devkit-md/containers/devkit-cli/components/core.md "core") | [Content store](../systems/devkit-md/containers/devkit-cli/components/content-store.md "content-store") | Publishes the saved task |
| [Content store](../systems/devkit-md/containers/devkit-cli/components/content-store.md "content-store") | [Web server](../systems/devkit-md/containers/devkit-cli/components/web-server.md "web-server") | Reports the change |
| [Web server](../systems/devkit-md/containers/devkit-cli/components/web-server.md "web-server") | [App shell](../systems/devkit-md/containers/web-ui/components/app-shell.md "app-shell") | Pushes tasks-updated to every open page |
