---
id: BACK-349
title: >-
  Publish DevKit as an Agent Skill with bundled guidance (no MCP resources
  required for instructions)
status: To Do
assignee:
  - '@codex'
created_date: '2025-12-18 21:59'
updated_date: '2026-08-07 21:27'
labels:
  - agent-skills
  - mcp
  - docs
  - distribution
dependencies: []
priority: medium
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
DevKit is installed by users (npm/brew/etc.) and agents already use the DevKit MCP tools for task operations. We want a first‑class Agent Skill that packages *all* agent guidance so skills‑compatible agents can learn the DevKit workflow without reading `devkit://…` resources. MCP tools remain the execution layer; the skill only supplies instructions. This should include everything currently in the MCP guidance set (agent nudge, workflow overview, task creation/execution/completion, init‑required) and be self‑contained (no `devkit://` references). The skill should be the canonical guidance to avoid drift; review the `devkit init` flow/agent‑nudge injection so it aligns with the skill‑based guidance.

Reference: https://agentskills.io/llms.txt
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 An Agent Skill package for DevKit exists with `SKILL.md` plus supporting markdown files covering: agent nudge, workflow overview, task creation, task execution, task completion, and init-required guidance.
- [ ] #2 Skill guidance is self-contained and does not reference `devkit://` resources; it still instructs agents to use DevKit MCP tools for all task operations and to never edit markdown files directly.
- [ ] #3 Agents can follow the skill guidance to understand when to create/search tasks and how to work with DevKit without needing MCP resources for instructions.
- [ ] #4 `devkit init`/agent‑instruction messaging is updated to align with skill‑based guidance (no instructions that rely on `devkit://` resources).
- [ ] #5 Skill guidance is treated as the canonical source so the MCP guidance content (if still present) remains consistent with it.
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Retired 2026-08-07 by maintainer decision. Superseded by BACK-595 (Ship DevKit as an Agent Plugin with skill-based instructions): the skill-packaging goal moved there under the Agent Plugins 1.0.0 spec with the guidance shipped as skills. This task's ACs #2 and #5 (instruct agents to use MCP tools; skill becomes the canonical guidance source) no longer match the shipped CLI-first guidance and the src/guidelines-as-canonical posture.
<!-- SECTION:NOTES:END -->
