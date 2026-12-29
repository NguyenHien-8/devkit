---
type: C4 Component
title: Agent instructions
status: stable
groma:
  id: agent-instructions
  parent: devkit-cli
  code:
    - scanner: typescript
      file: src/app/tui/startup.ts
    - scanner: typescript
      file: src/features/agent-instructions/agent-instructions.ts
    - scanner: typescript
      file: src/features/agent-instructions/cli/instructions.ts
    - scanner: typescript
      file: src/features/agent-instructions/guides/cli-instructions/index.ts
    - scanner: typescript
      file: src/features/agent-instructions/guides/human-instructions/index.ts
    - scanner: typescript
      file: src/features/agent-instructions/guides/index.ts
description: Workflow guides for agents and people, built into the executable
---

`devkit agent-instructions` lists the features and guides that ship in the executable, and agents use `devkit agent-instructions <guide>` for the current step. `devkit instructions` opens the guides written for people. Project setup can add a short pointer to these guides in the selected instruction files. Opening the terminal app or the browser refreshes older managed blocks when the embedded instructions change. An agent client set up for the 1.x MCP server still starts `devkit mcp`, which runs the same refresh so the old MCP block becomes the current block.
