# React scanner validation

## DevKit fixture

The source snapshot is DevKit commit `098ad2a5a72bc0fde9a37bdc81d57d2bdfbae82b`.
The fixture contains `src/`, `shared/`, `package.json` and `tsconfig.json` from
`git archive` in a temporary Git repository with an empty OKF 0.3 project.
It uses the default file selectors from the local scanner packages.

The selected interaction is under `src/features/tasks/web/components/`.
Lines start at one and UTF-16 offsets start at zero in the archived files with LF endings.

| Evidence | Source | Line | Offset |
| --- | --- | ---: | ---: |
| Invoking operation | `CleanupModal.tsx`, `handleExecuteCleanup` | 83 | 2869 |
| Callback invocation | `CleanupModal.tsx`, `onSuccess(result.message)` | 98 | 3503 |
| Concrete binding | `TasksPage.tsx`, `onSuccess={handleCleanupSuccess}` | 503 | 21127 |
| Handler | `TasksPage.tsx`, async `handleCleanupSuccess` arrow | 246 | 10902 |

## Observations

On Windows x64 with Bun 1.5.0, the [TypeScript scan](../typescript/observation-devkit.txt)
reported 490 files and 22 inferred relationships. TypeScript alone found no
callback edge from `CleanupModal` to `TasksPage`.

The React scanner 0.2.7 used TypeScript 6.0.3. It reported 137 TSX files,
119 callback invocations and 79 `unsupported-react-binding` diagnostics.
A repeated React scan produced an identical observation. These counts are specific
to this snapshot. Unsupported bindings remain unresolved.

After reconciliation, each of the two files retained one owner with separate
`typescript` and `react` code references. The combined map contained 490 components
and 72 observed relationships, including the React callbacks `onClose` and
`onSuccess` from `CleanupModal` to `TasksPage`. These observations describe
source evidence and do not establish authored relationships.

## Regression checks

Run the scanner build and the focused fixture tests from the DevKit root.

```sh
bun run --cwd engines/groma/plugins build typescript react
bun test --timeout=20000 --max-concurrency 1 ./engines/groma/plugins/tests/react-scanner.test.ts
```

The suite covers source positions, handler resolution, ambiguous bindings,
overlapping ownership in both scanner orders and packaged component outlines.
It uses its own small fixtures. To inspect the snapshot above, run `scannerFiles`
and each package's `scan` on the archive, reconcile TypeScript first, then
reconcile both observations with `reconcileScanObservations` and read the result
with `loadAnnotatedArchitecture`.
