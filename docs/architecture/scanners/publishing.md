# DevKit scanner packages

[NguyenHien-8/devkit](https://github.com/NguyenHien-8/devkit) maintains the
scanner sources under `engines/groma/plugins/scanners/`. DevKit packages
declare `AGPL-3.0`. The [notice archive](../../../.github/license/README.md) is independent of compilation.

Use the [local build guide](../../development/DEVELOPMENT.md#building-scanner-packages)
to prepare a package for the current host. The [scanner CI job](../../../.github/workflows/ci.yml)
checks the SDK, builds the host packages and runs the packaged fixture tests.
Publication requires separate maintainer authorization. The [DevKit release workflow](../../../.github/workflows/release.yml)
handles DevKit releases. A local build does not establish npm availability.

## Compatibility

The scanner contract is `@groma/scanner`. Packages keep their `@groma/scanner-<id>`
names and declare `groma.scanner.discovery.compatibility.groma` against the
embedded scanner host version. The `devkit` CLI version is independent.

Language-version declarations do not restrict installation. Plugins validate
source inputs using their bundled analysis tools. Consumers do not prepare
project dependencies or install a language SDK.
Record the compiler versions exercised by release examples as validation evidence,
not as exact language-version requirements in discovery metadata.

Go, Rust, TypeScript and Swift packages include native workers. Java includes a
compiler runtime built with `jlink`; C# installs a host-specific self-contained
.NET runtime through an exact optional dependency.
Those assets are assembled per platform. Swift also carries its parser libraries
and the Swift runtime needed on Linux and Windows. Python includes CPython and its
standard library through Pyodide WebAssembly assets. Framework packages carry
their compiler libraries and TypeScript declarations. PHP bundles a JavaScript
parser and does not need a PHP runtime. Official packages scan supported
fresh checkouts without project dependencies or language tools on PATH.

## Distribution

From a clean, reviewed checkout, build the selected scanner for the target host.
Run `node scripts/release/pack-scanner.mjs typescript <new-output-directory>`
with its scanner ID. The optional last argument selects a freshly built plugin
dist directory for the same revision. This packs a disposable copy and verifies
the extracted assets, product terms and source-linked notices. C# also produces
a runtime tarball. Keep both. Do not publish the local build directory directly.
Check the [redistribution conditions](../../../.github/license/README.md#before-distribution)
for the actual platform and runtime before publishing any tarball.

## Verification

Record the exact package versions, built targets, manually exercised targets
and [fresh-checkout results](fresh-checkout-validation.md). Check restoration
in a second project before claiming a package is ready for distribution.
