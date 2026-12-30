---
type: Groma Flow
title: Open the Groma map in the browser
tags:
  - architecture
  - web
groma:
  id: open-the-groma-map-in-the-browser
---

The DevKit server opens a Groma site on demand in the same process. The Architecture page uses a same-origin frame and passes the selected project, theme and task navigation to the bundled viewer. The map follows changes to project records and Git-backed OKF files while the session is open.

## Steps

| From | To | Action |
| --- | --- | --- |
| [Developer](../actors/developer.md "developer") | [App shell](../systems/devkit-md/containers/web-ui/components/app-shell.md "app-shell") | Opens Architecture for the selected project |
| [App shell](../systems/devkit-md/containers/web-ui/components/app-shell.md "app-shell") | [Architecture page](../systems/devkit-md/containers/web-ui/components/architecture-page.md "architecture-page") | Shows the architecture page |
| [Architecture page](../systems/devkit-md/containers/web-ui/components/architecture-page.md "architecture-page") | [API client](../systems/devkit-md/containers/web-ui/components/api-client.md "api-client") | Requests the project map status |
| [API client](../systems/devkit-md/containers/web-ui/components/api-client.md "api-client") | [Web server](../systems/devkit-md/containers/devkit-cli/components/web-server.md "web-server") | Fetches the project status and workspace links |
| [Web server](../systems/devkit-md/containers/devkit-cli/components/web-server.md "web-server") | [Architecture host](../systems/devkit-md/containers/devkit-cli/components/groma-map.md "groma-map") | Resolves project roots and the bundled engine version |
| [Architecture page](../systems/devkit-md/containers/web-ui/components/architecture-page.md "architecture-page") | [Architecture host](../systems/devkit-md/containers/devkit-cli/components/groma-map.md "groma-map") | Loads the same-origin frame with the DevKit theme |
| [Architecture host](../systems/devkit-md/containers/devkit-cli/components/groma-map.md "groma-map") | [DevKit Architecture Engine](../systems/devkit-md/containers/devkit-cli/components/devkit.md "devkit") | Creates the embedded engine router |
| [DevKit Architecture Engine](../systems/devkit-md/containers/devkit-cli/components/devkit.md "devkit") | [Architecture site](../systems/devkit-md/containers/devkit-cli/components/groma-site.md "groma-site") | Opens the site for the selected repository |
| [Architecture site](../systems/devkit-md/containers/devkit-cli/components/groma-site.md "groma-site") | [OKF architecture model](../systems/devkit-md/containers/devkit-cli/components/groma-okf.md "groma-okf") | Loads and validates the saved architecture |
| [Architecture site](../systems/devkit-md/containers/devkit-cli/components/groma-site.md "groma-site") | [Architecture task links](../systems/devkit-md/containers/devkit-cli/components/groma-work.md "groma-work") | Starts a work session for the map |
| [Architecture task links](../systems/devkit-md/containers/devkit-cli/components/groma-work.md "groma-work") | [Architecture work source](../systems/devkit-md/containers/devkit-cli/components/architecture-work.md "architecture-work") | Reads task data and subscribes to changes |
| [Architecture work source](../systems/devkit-md/containers/devkit-cli/components/architecture-work.md "architecture-work") | [Workspaces](../systems/devkit-md/containers/devkit-cli/components/workspaces.md "workspaces") | Loads the project tasks |
| [Architecture viewer](../systems/devkit-md/containers/web-ui/components/groma-viewer.md "groma-viewer") | [Architecture site](../systems/devkit-md/containers/devkit-cli/components/groma-site.md "groma-site") | Fetches the scene and listens for updates |
| [Architecture viewer](../systems/devkit-md/containers/web-ui/components/groma-viewer.md "groma-viewer") | [Map rendering](../systems/devkit-md/containers/web-ui/components/groma-rendering.md "groma-rendering") | Draws the map with task links |
| [Architecture viewer](../systems/devkit-md/containers/web-ui/components/groma-viewer.md "groma-viewer") | [Architecture page](../systems/devkit-md/containers/web-ui/components/architecture-page.md "architecture-page") | Reports the selected task and project |
| [Architecture page](../systems/devkit-md/containers/web-ui/components/architecture-page.md "architecture-page") | [Record navigation](../systems/devkit-md/containers/web-ui/components/record-navigation.md "record-navigation") | Opens task details beside the map |
