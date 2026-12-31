---
type: C4 Component
title: File storage
status: stable
tags:
  - storage
groma:
  id: file-storage
  parent: devkit-cli
  code:
    - scanner: typescript
      file: src/infrastructure/storage/utf8.ts
    - scanner: typescript
      file: src/features/documents/domain/document-path.ts
    - scanner: typescript
      file: src/features/tasks/domain/archived-task-move.ts
    - scanner: typescript
      file: src/infrastructure/storage/devkit-directory.ts
    - scanner: typescript
      file: src/infrastructure/storage/find-devkit-root.ts
    - scanner: typescript
      file: src/infrastructure/storage/operations.ts
    - scanner: typescript
      file: src/infrastructure/storage/replace-record.ts
      symbol: replaceRecordFile
    - scanner: typescript
      file: src/infrastructure/storage/stable-read.ts
    - scanner: typescript
      file: src/infrastructure/system/runtime-cwd.ts
    - scanner: typescript
      file: src/shared/path-within.ts
      symbol: isWithin
    - scanner: typescript
      file: src/infrastructure/storage/record-locks.ts
    - scanner: typescript
      file: src/infrastructure/storage/repository-roots.ts
      symbol: RepositoryRoots
    - scanner: typescript
      file: src/infrastructure/storage/write-record.ts
    - scanner: typescript
      file: shared/file-lock.ts
  technology: Node fs, AsyncLocalStorage
  color: yellow
  icon: storage
description: Reads and writes the devkit folder, with file locks
---

The project root anchors configuration discovery. The data root locates the selected devkit directory and its records, archives and attachments. Repository discovery identifies the project checkout and any separate checkouts containing linked folders. Stable reads account for changes in each of these checkouts. Record locks protect writes and ID allocation across processes. Atomic writes check revisions and preserve existing destinations on moves.

## Relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [src/infrastructure/storage/operations.ts](../../../../../../../../src/infrastructure/storage/operations.ts) | [src/infrastructure/markdown/parser.ts](../../../../../../../../src/infrastructure/markdown/parser.ts) | Parses records | In-process call |
| [src/infrastructure/storage/operations.ts](../../../../../../../../src/infrastructure/storage/operations.ts) | [src/infrastructure/markdown/serializer.ts](../../../../../../../../src/infrastructure/markdown/serializer.ts) | Serializes records | In-process call |
| [src/infrastructure/storage/operations.ts](../../../../../../../../src/infrastructure/storage/operations.ts) | [devkit/ folder](../../../../../externals/devkit-folder.md "devkit-folder") | Reads and writes files | Markdown, YAML |
| [src/infrastructure/storage/operations.ts](../../../../../../../../src/infrastructure/storage/operations.ts) | [src/features/tasks/domain/task-path.ts](../../../../../../../../src/features/tasks/domain/task-path.ts) | Resolves IDs to files | In-process call |
| [src/infrastructure/storage/operations.ts](../../../../../../../../src/infrastructure/storage/operations.ts) | [src/infrastructure/storage/config-serialization.ts](../../../../../../../../src/infrastructure/storage/config-serialization.ts) | Formats the config file | In-process call |
