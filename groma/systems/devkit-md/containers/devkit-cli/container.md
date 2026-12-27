---
type: C4 Container
title: DevKit CLI
status: stable
groma:
  id: devkit-cli
  parent: devkit-md
  technology: Bun, TypeScript, compiled to one binary
description: DevKit commands, terminal interface and local web server
---

One executable supports commands, a terminal interface and a local web server. A command such as `devkit task create` runs and exits. `devkit board` opens the interactive board. `devkit browser` starts the HTTP and WebSocket server that serves the bundled web app, and `devkit browser export` writes that app as a static site. Each entry point uses the project core for validation, identity and Markdown storage.
