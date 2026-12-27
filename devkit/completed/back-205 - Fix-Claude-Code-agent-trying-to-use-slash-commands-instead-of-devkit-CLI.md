---
id: BACK-205
title: Fix Claude Code agent trying to use slash commands instead of devkit CLI
status: Done
assignee:
  - '@claude'
created_date: '2025-07-25'
updated_date: '2025-07-25'
labels:
  - bug
  - agent
dependencies: []
priority: high
---

## Description

The project-manager-devkit agent is attempting to use slash commands like '/create-task' which don't exist in the devkit system. The agent should be using proper devkit CLI commands like 'devkit task create' as documented in the agent file.

## Acceptance Criteria

- [x] Agent correctly uses 'devkit task create' command
- [x] Agent no longer attempts to use slash commands
- [x] Claude Code properly invokes devkit CLI commands instead of non-existent slash commands

## Implementation Plan

1. Analyze the agent file to understand why slash commands are being used
2. Add explicit warnings and examples to prevent slash command usage
3. Provide concrete CLI command examples
4. Test the updated agent behavior

## Implementation Notes

Updated the project-manager-devkit.md agent file to be more explicit about NOT using slash commands. Added clear warnings, concrete examples of correct CLI usage, and a specific example showing what NOT to do. The agent now clearly states 'NEVER use slash commands' and provides the exact format for devkit CLI commands.
