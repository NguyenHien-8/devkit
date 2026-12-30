---
type: C4 Component
title: Git operations
status: stable
tags:
  - storage
groma:
  id: git-operations
  parent: devkit-cli
  code:
    - scanner: typescript
      file: shared/git.ts
      symbol: gitSucceeded
    - scanner: typescript
      file: src/infrastructure/git/operations.ts
    - scanner: typescript
      file: src/shared/github-file-url.ts
      symbol: buildGitHubFileUrl
  technology: git CLI
  color: yellow
  icon: repository
description: Runs git for auto-commits and cross-branch reads
---

Wraps the git command line. It stages and commits task changes (with --no-verify when bypassGitHooks is set), lists local, remote and recent branches and worktrees, fetches remotes, and reads trees and file contents from other refs for cross-branch loading. It also builds the GitHub address of a file. Remote operations can be switched off in config.

## Relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [src/infrastructure/git/operations.ts](../../../../../../../../src/infrastructure/git/operations.ts) | [Git](../../../../../externals/git.md "git") | Runs git commands | git CLI |
