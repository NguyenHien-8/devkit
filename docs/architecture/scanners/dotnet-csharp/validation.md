# C# scanner qualification

Local qualification on 8 September 2026 used macOS arm64, Bun 1.4.1, .NET SDKs 10.0.400 and 9.0.317, Roslyn 5.9.0.0.

The worker uses Roslyn and MSBuild to extract canonical operations and validate
project context. Restore keeps the project's normal NuGet audit policy.

The selected real project is [FluentValidation 12.0.0](https://github.com/FluentValidation/FluentValidation/tree/5365d9294812c8a5c5a7f4d7447c9a65b79a025b), commit `5365d9294812c8a5c5a7f4d7447c9a65b79a025b`. Its original `global.json` selects SDK 9.0.317 even when SDK 10.0.400 is also installed. The selected input is `src/FluentValidation/FluentValidation.csproj`. Normal explicit restore succeeds with no dependency or source changes.

## Evidence and consumer checks

Two fresh workers produced byte-identical complete observations: 138 source files, one project scope, 820 implemented operations, and 1,352 explicit invocation records. These are evidence counts, not a measure of architecture quality.

The source witnesses match the research baseline:

- `AbstractValidator.cs:271` resolves construction and `When` to `Internal/ConditionBuilder.cs` without unresolved alternatives.
- `AbstractValidator.cs:349,359` retains `OnRuleAdded` as a known virtual declaration candidate with `unresolved: true`.

The package was relocated into a path containing spaces and loaded by the compiled test host. The independent project-reference fixture produced six files, two project groups, 19 operations, and 24 invocations. Repeated scans preserved the map byte-for-byte. Combining the two partial-operation files in the test host kept their common curated owner after a valid source edit. A deliberate compilation failure preserved the complete previous map.

The compiled test host also scanned the pinned FluentValidation project. The first scan took 2.477 seconds on this machine. The second scan preserved all architecture Markdown. Adding a valid TypeScript probe and a broken C# probe made the combined scan fail before reconciliation; the map remained byte-identical. The probes were removed and tracked application source stayed unchanged.

## macOS restore regression

The research failure reproduced on SDK 10.0.400: absolute solution paths below `/var/folders` reached NuGet together with their `/private/var/folders` aliases, and restore reported an already-existing `project.assets.json`. Passing the solution path relative to the fixture's working directory resolves this supported case. Both fixture restore helpers now use relative input; no retry, audit override, timeout increase, or assertion removal was used.

The original default Roslyn test command passes all 17 tests, including that solution case. Eight concurrent Bun tests cover input selection, configuration, scan-trigger files, tooling readiness, failed worker output, and bounded process failure. Focused lint and TypeScript checks pass.

## Domain tests

Run `bun run --cwd engines/groma/plugins test:csharp` with .NET 10 installed. These tests cover source
operation resolution, hierarchy, and ownership. The results above record the
historical qualification run; package and configuration checks are not part
of the automated test suite.
