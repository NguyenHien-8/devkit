# Fresh-checkout scanner validation

## DevKit 1.1.0 validation on Linux x64

On 2026-12-30, all 26 scanner IDs in the [maintenance pin](../../../scripts/architecture/upstream.json)
passed the [fixture comparison](../../../scripts/architecture/compare-scanners.ts) and the
[compiled DevKit smoke test](../../../scripts/architecture/qualify-scanners.ts) on Ubuntu 24.04 x64.
The eight additional native packages were Java, Kotlin, Scala, COBOL, C#, Dart, NASM and Swift.
They also passed the isolated fresh-checkout suite with Git on PATH and no project dependencies.

The comparison uses the same source fixtures and scanner settings for both implementations.
It covers selected files, scan evidence including calls and operations, component ownership,
relationships, authored OKF content, Git comparison and a refresh with one scanner absent.
These results apply to the [selected examples](../../../engines/groma/plugins/tests/scanner-examples.ts).
Other language constructs, plugin implementations and host combinations require their own checks.

See [independent maintenance](../../development/DEVELOPMENT.md#independent-maintenance)
for the build and comparison commands.

## Earlier macOS arm64 run

Validated on macOS arm64 on 2026-09-15. These are local source and package
checks, not a published release or qualification of other platforms.

## Installed packages

All nine staged packages were copied outside the source checkout and scanned
independent fixtures. Each child process had an empty home directory and only
Git on PATH. The fixture contained no installed project dependencies, restored
packages or generated build output. The harness rejected JavaScript network
fetches. Each scanner returned declarations, operations and calls; all except
the syntax-only Python scanner retained proven local targets. Repeated results
were identical and the fixture bytes were unchanged: 9 tests, 71 assertions.

```sh
GROMA_TEST_PACKAGES=/path/to/staged-packages bun test --timeout 60000 ./engines/groma/plugins/tests/scanner-fresh-checkout.test.ts
```

Additional domain tests cover React, Vue and Angular callbacks without
`node_modules`, Java missing-type uncertainty, Go local calls, Rust module and
method resolution, and C# overloads, extensions and partial implementations.
C# fixtures run without `dotnet restore`. The .NET runner itself uses a local
communication socket; it requires permission to open that socket.

## callforpapers

A disposable source-only copy of revision
`1cb6783f3379664e3f176e72c5419064ce24dbfd` was scanned with the packaged Java,
TypeScript and Angular scanners. There was no `node_modules`, prepared Maven
cache or language tool on PATH. No project build or dependency install ran.

The combined result contains 665 Java files, 530 TypeScript files and 195 HTML
templates: 1,390 unique file owners, 1,394 architecture elements and 1,397
Markdown files. The 47 Angular relationship rows match the earlier prepared
checkout. The company-merge dialog still supplies `merged`, `cancelled` and
`error` callbacks to the company-list component. Inline-template child components
can supply outputs to an external parent template; scanning inline parent
bindings remains outside the supported extraction.

Two final scans took 5.09 and 4.76 seconds. Every architecture Markdown file was
byte-identical between runs; project source and dependency declarations were
unchanged. Existing framework fixtures also verify curated ownership and
preservation of authored architecture.

Missing external Java definitions become one summary diagnostic and uncertain
calls. They do not prevent inventory or local call evidence. Diagnostics are
indexed by source file so checking individual calls does not repeatedly search
all project errors. This scan reports missing-type limitations; it does not
claim that the application compiles or that Spring injection and HTTP wiring
are inferred.

## Delivery

Java includes a compiler runtime; C# includes a self-contained .NET runtime.
Python includes Pyodide 314.0.8 with CPython 3.14.2 and the standard library.
Go, Rust and TypeScript include their native analysis workers. Framework
packages include their compiler libraries. Runtime licenses and notices travel
with the packages. See the [DevKit scanner build guide](../../development/DEVELOPMENT.md#building-scanner-packages) for host checks.
