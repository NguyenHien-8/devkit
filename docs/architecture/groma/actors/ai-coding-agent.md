---
type: C4 Actor
title: AI coding agent
description: Claude Code, Codex, Gemini CLI, Kiro and other assistants
status: stable
tags:
  - agents
groma:
  id: ai-coding-agent
  color: violet
  icon: agent
---

An AI assistant reads `devkit agent-instructions`, then follows the guide for its current step. It uses the CLI to search for work, record a plan, update tasks and check acceptance criteria. The developer can review the same Markdown records in Git.

## Relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [AI coding agent](ai-coding-agent.md "ai-coding-agent") | [Commands](../systems/devkit-md/containers/devkit-cli/components/commands.md "commands") | Runs devkit commands | Shell |
| [AI coding agent](ai-coding-agent.md "ai-coding-agent") | [Agent instructions](../systems/devkit-md/containers/devkit-cli/components/agent-instructions.md "agent-instructions") | Reads workflow guides | devkit agent-instructions |
