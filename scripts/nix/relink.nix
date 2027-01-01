# Shared by the release and the optional Nix source output. Keep compilation independent.
{ pkgs }:
let
  pins = builtins.fromJSON (builtins.readFile ../../.github/license/runtimes/relink.json);
  archive = name: pin: pkgs.fetchurl {
    url = "https://codeload.github.com/oven-sh/${name}/tar.gz/${pin.rev}";
    inherit (pin) hash;
  };
  # GitHub cannot generate WebKit tarballs. Keep all source, tools and build
  # configuration, omitting browser test corpora and websites.
  webkit = pkgs.fetchgit {
    url = "https://github.com/oven-sh/WebKit.git";
    inherit (pins.webkit) rev hash;
    fetchSubmodules = false;
    sparseCheckout = [ "Source" "Tools" "WebKitLibraries" "Configurations" ];
  };
in
pkgs.runCommand "devkit-relink" { } ''
  mkdir -p "$out" bun tinycc
  tar xzf ${archive "bun" pins.bun} --strip-components=1 -C bun
  tar xzf ${archive "tinycc" pins.tinycc} --strip-components=1 -C tinycc
  ln -s ${webkit} WebKit
  grep -F 'const WEBKIT_VERSION = "autobuild-${pins.webkit.rev}"' bun/scripts/build/deps/webkit.ts
  grep -F 'const TINYCC_COMMIT = "${pins.tinycc.rev}"' bun/scripts/build/deps/tinycc.ts
  grep -F '"version": "${pins.bun.version}"' bun/package.json
  grep -F '"build:release:local"' bun/package.json
  for file in bun/scripts/build.ts bun/LICENSE.md tinycc/COPYING tinycc/libtcc.c \
    WebKit/Source/JavaScriptCore/COPYING.LIB WebKit/Source/JavaScriptCore/CMakeLists.txt \
    WebKit/Source/WTF/CMakeLists.txt WebKit/Source/bmalloc/CMakeLists.txt; do
    test -s "$file"
  done
  set -o pipefail
  tar --format=gnu --sort=name --mtime=@1 --owner=0 --group=0 --numeric-owner \
    --mode='u+rwX,go+rX,go-w' -cf - bun tinycc -C ${webkit} --transform='flags=r;s,^\.,WebKit,' . \
    | gzip -n > "$out/DEVKIT-RELINK.tar.gz"
  cd "$out"
  gzip -t DEVKIT-RELINK.tar.gz
  sha256sum DEVKIT-RELINK.tar.gz
  echo "${pins.sha256}  DEVKIT-RELINK.tar.gz" | sha256sum --check -
''
