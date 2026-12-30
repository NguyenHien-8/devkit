---
type: C4 System
title: Git
description: Version history for the project and its tasks
status: stable
tags:
  - git
groma:
  id: git
  technology: git CLI
  color: blue
  icon: repository
---

The project's Git repository, driven through the git command line. DevKit stages and commits task changes when autoCommit is on, lists recent local and remote branches and linked worktrees, reads task, document and decision files from them so people see work that is not merged yet, and fetches remotes when remoteOperations is on. Projects created with --no-git work without it.
