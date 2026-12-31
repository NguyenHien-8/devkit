# Reference coverage

[Maintenance pins](../../scripts/architecture/upstream.json) identify the architecture reference and the Core comparison through the marker migration. They are review inputs only. The Core comparison covers text editing, saved views, date sorting, JSON settings and section handling. It does not imply a repository-wide sync.

## Selected Core updates

The focused comparison against `1c05f3ecf5eb0a975d4148ed3d1107af31697b8d` covers field revisions (`0fc01ac9`), Turkish localization (`1cbd359f`), file locks and CLI signals (`36979740`), and Markdown checkboxes (`7baa65eb`). The notice below applies to the adapted sources and tests. DevKit requires the displayed revision for checkbox writes, preserves headerless files, and shares the lock implementation with external workspaces and the scanner cache. No reference checkout is required to build or run these features.

## Checking the embedded viewer

Compare against the Git tree named by `revision` in the maintenance pins. Run
`bun scripts/architecture/sync-architecture.ts <checkout>` without `--write` for
the source and suite inventory. A mapped filename alone cannot establish behavioral
parity. Run the engine tests, then build the selected scanner packages and run
`bun scripts/architecture/compare-scanners.ts <checkout> <scanner IDs...>`.
Use matching SDKs on both sides. The comparison includes file selection, scanner
output, ownership, relationships, partial reconciliation, curated text and a
working-tree comparison with a fixture commit.

| Surface | Behavior to check |
| --- | --- |
| Map | [Projection](../../engines/groma/tests/upstream/web-map-presentation.test.ts), [colors and routes](../../engines/groma/tests/unit/architecture-color.test.ts) and [layout](../../engines/groma/tests/unit/sheet-compose.test.ts) share the saved C4 graph. Toggle Iso, 2D and Layers with the keyboard and check Tags and source navigation on the same selection. |
| Appearance | [First paint and shared links](../../engines/groma/tests/web/web-map-theme.test.ts), [shell transitions](../../tests/web/web-theme.test.tsx) and [iframe messages](../../tests/web/web-groma-architecture.test.tsx) cover the shell and viewer boundary. Check the picker at desktop and narrow widths, including a published snapshot. |
| Authoring and scans | [Controlled reconciliation](../../engines/groma/tests/integration/controlled-scan.test.ts) keeps Preview and Apply separate. Inspect a draft and a historical revision before saving. Verify that a published view cannot edit or install plugins. |
| Storage and projects | [External storage](../../tests/integration/external-storage.test.ts) and the [embedded router](../../tests/api/server-groma-plugin.test.ts) cover source and data roots, workspace links, access and scan policy. |

## Architecture suites with a different host

The following rows map the excluded reference suites to behavior in DevKit. Run the linked tests with Bun from the root for Core or from `engines/groma` for the engine. Package publication and installing another product are outside the embedded contract.

| Reference suite | Native behavior and verification |
| --- | --- |
| work-source/cli | The [project adapter](../../tests/api/server-groma-plugin.test.ts) reads records and details directly. No child CLI is required. |
| work-source/lifecycle | The same test opens and cancels a live work stream, then stops the router. |
| work-source-selection | The server binds the source to an authorized checkout. The [workspace API](../../tests/api/server-workspace.test.ts) exercises project selection. |
| card-map | [Task camera](../../engines/groma/tests/upstream/web-task-camera.test.ts) and [task connections](../../engines/groma/tests/unit/work-pins.test.ts) cover navigation and pins. |
| npm-packaging | [Compiled smoke checks](../../scripts/build/tests/smoke-compiled-build.ts) exercise embedded resources. DevKit ships one CLI. |
| scanner-release | The [scanner comparison](../../scripts/architecture/compare-scanners.ts) and [CI workflow](../../.github/workflows/ci.yml) validate locally packaged scanners. |
| terminal-lifecycle | [Terminal sessions](../../engines/groma/tests/upstream/terminal-session.test.ts) and [shell tests](../../tests/tui/tui-app-shell.test.ts) exercise shutdown and keyboard handling. |
| web-browser-open | [Browser opening](../../tests/api/server-browser-open.test.ts) runs through the shared server. |
| web-startup | [Port selection](../../tests/cli/cli-browser-port.test.ts) and [map startup](../../tests/api/server-groma-plugin.test.ts) cover binding, on-demand scanning and session themes. |
| welcome-model | [Root entry](../../tests/cli/cli-root-entry.test.ts) and [storage setup](../../tests/integration/external-storage.test.ts) use DevKit Projects. |
| npm-launcher | [DevKit launcher](../../tests/cli/cli-launcher.test.ts) resolves the platform executable. |

## Notice for adapted Core code and tests

```text
MIT License

Copyright (c) 2025 Backlog.md

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```
