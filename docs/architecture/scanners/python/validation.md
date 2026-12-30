# Python scanner local qualification

Executed on 13 September 2026 on macOS arm64 with Python 3.14.3, Bun 1.4.1,
Node 24.13.0 and pnpm 10.28.2. The candidate was
`@groma/scanner-python@0.1.0`. These are local results, not a claim that the
package has been published or exercised on Linux or Windows.

## Projects and results

| Project | Cloned revision | Python files | Python operations | Unresolved Python calls | Combined unique source files |
| --- | --- | ---: | ---: | ---: | ---: |
| [FastAPI full-stack template](https://github.com/fastapi/full-stack-fastapi-template) | `cb740b656d7a0a6c5e12c7bf8e50343ec94ee9c7` | 28 | 74 | 424 | 130 |
| [marimo](https://github.com/marimo-team/marimo) | `1793fe560831387febc83979461baf2be71a93d8` | 1,551 | 13,221 | 45,861 | 2,824 |

Both projects combine Python with React and TypeScript. FastAPI exercises a
nested backend project beside a frontend; marimo exercises a larger Python
notebook application and a multi-package frontend. Counts reflect the scanner's
documented source scope, including unignored examples and development files.
They do not claim an architectural component for each responsibility.

Both packed-plugin Python-only scans passed. Their second scans created zero
records and refreshed 28 and 1,551 components respectively. After adding the
local TypeScript and React packages, both combined scans passed without scanner
failures. The compiled test host repeated those combined scans with zero
new records, refreshing 130 and 2,824 components respectively. Inspection of the
saved Code references found no source file assigned to more than one component.
React inspected 70 and 622 files respectively; these overlap TypeScript files,
so scanner file counts must not simply be added together.

Python returned its `PYTHON_SYNTAX_ONLY` diagnostic. React reported unsupported
bindings through its existing diagnostics. Python framework routing, dependency
injection, cross-language HTTP interactions and runtime call targets were not
inferred. No application servers, databases or full application test suites
were started. Project source and dependency lockfiles were not changed. Project
initialization added its own configuration and agent-instruction entries.

## Reproduce the local package checks

From the DevKit checkout, [prepare the scanner workspace](../../../development/DEVELOPMENT.md#building-scanner-packages)
and run the package checks.

```sh
bun run --cwd engines/groma/plugins build python
bun test --timeout 20000 ./engines/groma/plugins/tests/python-scanner.test.ts
```

The local package declares `AGPL-3.0`. It includes its own analysis runtime.
Check it in a disposable project with `devkit architecture plugin add`,
`devkit architecture scanner check` and `devkit architecture scan`.

The historical checks used the project's existing lockfile:
`bun install --frozen-lockfile --ignore-scripts` in FastAPI's `frontend`, and
`pnpm install --frozen-lockfile --ignore-scripts` at marimo's root. Python
project dependencies were not installed.

TypeScript and React packages were built with their existing `build.ts` entry
points, copied into each clone's excluded `tools` directory, then added to the test project.

```sh
devkit architecture plugin add ./tools/typescript-scanner
devkit architecture plugin add ./tools/react-scanner
devkit architecture scanner discover --json
devkit architecture scan
```

| Artifact | SHA-256 |
| --- | --- |
| Packed Python candidate | `445fcbef4d07a0edb2184aafccaf40604b11b37749b688330f43607b45b3b10a` |

## Repository and release checks

`bun test ./engines/groma/plugins/tests/python-scanner.test.ts` passed four concurrent tests with
28 assertions. Fixtures prove deterministic evidence, nested ownership,
function ownership, UTF-16 positions with Unicode and CRLF, exclusion boundaries,
source-only projects, failure without partial output and no source execution.

`bun run check` passed Biome, TypeScript, 16 Node tests and 311 Bun tests.
Six existing opt-in Go/Rust tests were skipped. `bun run build`, frozen-lockfile
installation and `git diff --check` also passed.

See [DevKit scanner packages](../publishing.md) for package checks.

## v0.3.2 package validation

On 14 September 2026, the position test also checked a Unicode U+2028 character
inside a string, with CRLF source lines. The worker uses Python source line
boundaries and preserves the original line endings. The regression failed
before this correction and passed after it.

The corrected package was built, packed, and installed into both retained
qualification projects. Combined Python, TypeScript, and React scans passed:
FastAPI created zero records and refreshed 130; marimo created zero records
and refreshed 2,824. The package SHA-256 is
`0326650983bf0d04b2b98ae67e171320667c64ae8815b9ec7acffa7ef39a9b4c`.
The archive is `/tmp/groma-scanner-python-0.1.0.tgz`.

The full repository check passed: lint, type checks, 16 Node tests and 312 Bun
tests, with six existing optional native-tool tests skipped. The four Python
tests passed with 28 assertions.
