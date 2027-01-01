# DevKit distribution notices

DevKit's approved product license is **AGPL-3.0** (version 3 only).
See the [product terms](../../LICENSE) and identical [Engine terms](../../engines/groma/LICENSE).
Rust and Nix use their equivalent identifiers. These declarations cover DevKit's
contributions and do not replace the rights or conditions below.

## Provenance and coverage

- Retain [Backlog.md](LICENSE-Backlog.md) and [Groma](LICENSE-groma.md) notices
  for inherited and modified code. Reference copies are
  [Backlog.md](https://github.com/MrLesk/Backlog.md/blob/0a20bc83f55187038997e67a5e956050591a1b2b/LICENSE)
  and [Groma](https://github.com/MrLesk/groma.md/blob/5736f3d1b44425d66e72ba0c8d87c624771d2eae/LICENSE).
  The DevKit commit history identifies subsequent changes and dates.
- [Geist](fonts/OFL.txt) and [DejaVu](fonts/DejaVu.txt) cover the Browser and
  Architecture font assets. Preserve the font-specific terms when copying them.
- [Dependency notices](dependencies.txt) group matching terms from the Bun
  lockfiles, installed packages and integrity-checked target packages.
  They include transitive and build-only software. Inclusion does not imply
  every component ships in every artifact. See the patch for [gray-matter](../../patches/gray-matter@4.0.3.patch).
  @resvg/resvg-wasm 2.6.2, copyright (c) 2021-present, yisibl(一丝), uses
  [MPL 2.0](scanners/python/THIRD-PARTY-NOTICES.txt#L8).
  [Source](https://github.com/yisibl/resvg-js/tree/9ca058462ac529120c8cc84ddcd6fef644cc5406).
- [Scanner notices](scanners/) supplement the dependency texts with grammar
  revisions, modifications, worker and runtime terms, [Rust crate licenses](scanners/rust/dependencies.txt)
  and [C# notices](scanners/csharp.txt). C and C++ grammar terms also apply to
  their MQL5 copies. The pinned web-tree-sitter runtime is 0.27.3, separate
  from the grammar generator. Keep vendor notices inside runtime images and JARs.
- [Bun](runtimes/Bun.md) reproduces [Bun 1.5.0's terms and library list](https://github.com/oven-sh/bun/blob/bun-v1.5.0/LICENSE.md).
  [Native components](runtimes/Native.txt) retain pinned upstream texts including
  BoringSSL, Highway, lol-html, LS-QPACK, LSQUIC, TinyCC, clap and SQLite.
  TinyCC's contributor statements do not establish blanket relicensing.
  [WebKit notices](runtimes/WebKit.txt) include JavaScriptCore COPYING.LIB and
  WebCore LICENSE-APPLE from the [pinned WebKit source](https://github.com/oven-sh/WebKit/tree/98ba5155977261a0fdb17431816ab17b7fff031b).

## Corresponding source and relinking

Standalone executables include JavaScriptCore (GNU Library GPL v2, §6)
and TinyCC (GNU Lesser GPL v2.1, §6) through Bun. Their use is governed by
those terms. You may modify the work for your own use and reverse engineer it
to debug your modifications. See the original terms in runtimes/WebKit.txt
and runtimes/Native.txt, including individual file exceptions in the sources.
The Nix JavaScript bundle uses a separate Bun runtime. Neither library is
part of the static HTML exports.

For each binary release keep **DEVKIT-RELINK.tar.gz**, **DEVKIT-NOTICES.txt**,
SHA256SUMS and DevKit's matching source download available together. This
uses the source option and equivalent download access (v2 §6(a,c) and
v2.1 §6(a,d)). No written offer or signing credentials are required to use
these downloads. Check the archive against SHA256SUMS and the
[reviewed source pins](runtimes/relink.json). The archive contains Bun's
source and build scripts, TinyCC, and the pinned WebKit fork's complete
Source, Tools, WebKitLibraries, Configurations and top-level files. Browser
test collections and websites are excluded. For a Nix installation obtain
the same materials with `nix build github:NguyenHien-8/devkit/<commit>#relink`
using the full commit in share/doc/devkit/DEVKIT-NOTICES.txt. The archive
is in result/. This separate output avoids installing sources to run DevKit.

1. Unpack the archive into a fresh directory outside a Git worktree. Use a
   case-sensitive filesystem with symlink support. Consult bun/CONTRIBUTING.md
   and bun/docs/project/building-windows.mdx for platform prerequisites
   including LLVM 23.1.1, the pinned Rust toolchain and a bootstrap Bun.
   Allow network access to restore the other dependencies pinned by Bun.
2. Modify WebKit or tinycc in place. In the extracted bun directory use
   `bun scripts/build.ts --profile=release-local --build-dir=build/release-local --local-deps=WebKit=../WebKit,tinycc=../tinycc`.
   This selects both local trees instead of fetching a precompiled JavaScriptCore
   or resetting TinyCC. Do not run sync-webkit-source over your edits. Verify
   the rebuilt binary under build/release-local with `--version`.
3. Download the exact DevKit source indicated in DEVKIT-NOTICES.txt, including
   its patches and lockfiles. Follow the [build guide](../../docs/development/DEVELOPMENT.md)
   and run `bun install --frozen-lockfile --linker=isolated`. Set
   `DEVKIT_BUILD_EXECUTABLE_PATH` to the absolute path of your rebuilt Bun
   and `DEVKIT_BUILD_TARGET` to its matching target (such as `bun-linux-x64`).
   Run `bun scripts/build/build.ts` and test the local executable with
   `--version`. For an installed Nix bundle, set `DEVKIT_BUNDLE_ASSET_DIR`
   to the installation's lib/devkit directory and run its cli.js with the
   rebuilt Bun. The official release identity check is separate from local
   rebuilding. Local macOS builds may require ad hoc signing.

Keep the same source access available to network users of modified versions.

## Before distribution

Review the actual target payload, including nested archives, for permission,
attribution, modifications, source availability and applicable relinking and
installation information. Supply the corresponding source, required objects
and build materials alongside downloads where upstream references alone do
not suffice. Withhold publication if any obligation remains unresolved.

Confirm the actual runtime matches these sources on every target. Test local
rebuilding before signing off on redistribution. Do not claim independent legal
clearance from automated checks. Check the exact JDK, Swift and .NET runtime
images for each target. The C# snapshot covers win-x64 10.0.13 and SDK 10.0.402.
Do not infer a separate grant for bun-plugin-tailwind from Tailwind's license.
Preserve both spellings in the remark-github-blockquote-alert credits.
Platform packages outside the six executable targets and developer tools
require a separate review if redistributed.

1. On runtime changes, review the source pins and verify the upstream Bun build
   scripts select these exact revisions. Use `nix build .#relink -L`. A digest
   change fails the build and prints the candidate hash. Inspect the inputs and
   reproduce that digest in an isolated checkout before committing the new pin. Run
   `node scripts/release/distribution.cjs verify-relink result <full-commit>`.
   Compare changes to lockfiles, runtime pins, scanner builds and assets with
   their actual sources. Update this archive without rewriting upstream terms.
   Run `node scripts/release/distribution.cjs inventory` and review the diff
   against [SHA256SUMS](SHA256SUMS) before replacing that file with the reviewed
   UTF-8 output. Hashes cover LF-normalized text and original binary bytes.
   This detects drift in reviewed inputs. It cannot validate legal rights.
2. From a clean committed checkout, use
   `node scripts/release/distribution.cjs stage <directory> <full-commit>`
   then `verify` with the same arguments. Include DEVKIT-NOTICES.txt unchanged.
   Run `node --test scripts/release/tests/distribution.cjs` for negative checks.
   [Release steps](../../docs/development/DEVELOPMENT.md#publishing-steps)
   bind publication to the reviewed notice digest for that software revision.
3. Pages stages a disposable exported site with `node scripts/release/site.mjs
   stage <directory> <full-commit> reviewer` then verifies it. Use `comparison`
   for a PR export with the trusted software commit, or `map` for a standalone
   Architecture export. Keep the notices beside each index. Nix installs them
   in share/doc/devkit. Follow [scanner packaging](../../docs/architecture/scanners/publishing.md#distribution)
   for registry tarballs. Ordinary compilation, local export, tests and
   execution do not use this archive.
