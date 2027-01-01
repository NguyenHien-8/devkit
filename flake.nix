{
  description = "DevKit - A markdown-based task management CLI tool";

  inputs = {
    nixpkgs.url = "github:NixOS/nixpkgs/nixos-unstable";
    flake-utils.url = "github:numtide/flake-utils";
    bun2nix = {
      url = "github:nix-community/bun2nix/2.1.2";
      inputs.nixpkgs.follows = "nixpkgs";
    };
  };

  outputs =
    {
      self,
      nixpkgs,
      flake-utils,
      bun2nix,
      ...
    }:
    flake-utils.lib.eachSystem
      [
        "x86_64-linux"
        "aarch64-linux"
        "aarch64-darwin"
      ]
      (
        system:
        let
          pkgs = import nixpkgs {
            inherit system;
            overlays = [ bun2nix.overlays.default ];
          };
          avx2BunArchive = pkgs.fetchurl {
            # Pin an AVX2-only control independently of the packaged Bun runtime.
            url = "https://github.com/oven-sh/bun/releases/download/bun-v1.3.13/bun-linux-x64.zip";
            hash = "sha256-ecB3H6i5LDOq5B4VoODTB+qZ0OLwAxfHHGxTI3p44lo=";
          };
          packageJson = pkgs.lib.importJSON ./package.json;
          bunDeps = pkgs.bun2nix.fetchBunDeps {
            bunNix = ./bun.nix;
            overrides = pkgs.bun2nix.patchedDependenciesToOverrides {
              patchedDependencies = pkgs.lib.mapAttrs (_: path: ./. + "/${path}") (
                packageJson.patchedDependencies or { }
              );
            };
          };
          bunRuntime = pkgs.bun.overrideAttrs (final: bun: {
            version = "1.5.0";
            src = final.passthru.sources.${system};
            passthru = bun.passthru // {
              sources = {
                aarch64-darwin = pkgs.fetchurl {
                  url = "https://github.com/oven-sh/bun/releases/download/bun-v1.5.0/bun-darwin-aarch64.zip";
                  hash = "sha256-8ZTCyXwYzzseVbW+hrzG8x2PthThltomaYbfRAJ+bmc=";
                };
                aarch64-linux = pkgs.fetchurl {
                  url = "https://github.com/oven-sh/bun/releases/download/bun-v1.5.0/bun-linux-aarch64.zip";
                  hash = "sha256-JPAjC8twdHz0iSAZeiK6TgV9Z2NjgaOnZLanf3Bi8Vk=";
                };
                x86_64-linux = pkgs.fetchurl {
                  url = "https://github.com/oven-sh/bun/releases/download/bun-v1.5.0/bun-linux-x64.zip";
                  hash = "sha256-qIJw1DASw90L9B8Zd691OFHDg7F5yImuHbqCLENTO44=";
                };
              };
            };
          });
          # Use the same LTS patch as setup-node, independently of the Nixpkgs release cycle.
          nodeVersion = pkgs.lib.trim (builtins.readFile ./.node-version);
          nodeTarget = {
            x86_64-linux = "linux-x64";
            aarch64-linux = "linux-arm64";
            aarch64-darwin = "darwin-arm64";
          }.${system};
          nodeArchive = pkgs.fetchurl {
            url = "https://nodejs.org/dist/v${nodeVersion}/node-v${nodeVersion}-${nodeTarget}.tar.xz";
            sha256 = {
              linux-x64 = "382e7f8a496c242fcfa2063d23d7904cb5b0629a6cb059e26548f047511e41ae";
              linux-arm64 = "47740c479c839dec174bfffccda8207540211c4d33031759fa168472f2fa6420";
              darwin-arm64 = "6c0bb15defe2f5ce840456c1fbb47a9e53a5783ae6a6da0014b73bb81f0d2d20";
            }.${nodeTarget};
          };
          # The bundled npm 11 cannot run the repository's strict Nix lock update.
          npmArchive = pkgs.fetchurl {
            url = "https://registry.npmjs.org/npm/-/npm-12.2.3.tgz";
            hash = "sha512-ovmNRRe76Jvcp1E6iOePQ6H9Zr4XMOrqgfaeGNhtRvP3XSl2Lo/a9C1N5/jRlLLrsqCem/omgGdZHpZ5a6yn1Q==";
          };
          nodeRuntime = pkgs.runCommand "nodejs-${nodeVersion}" {
            nativeBuildInputs = pkgs.lib.optional pkgs.stdenv.hostPlatform.isLinux pkgs.patchelf;
          } ''
            mkdir -p "$out/lib/node_modules/npm"
            tar -xJf ${nodeArchive} --strip-components=1 --exclude='*/lib/node_modules/npm' -C "$out"
            tar -xzf ${npmArchive} --strip-components=1 -C "$out/lib/node_modules/npm"
            ${pkgs.lib.optionalString pkgs.stdenv.hostPlatform.isLinux ''
              patchelf --no-sort --set-interpreter "${pkgs.stdenv.cc.bintools.dynamicLinker}" \
                --set-rpath "${pkgs.lib.makeLibraryPath [ pkgs.stdenv.cc.cc.lib ]}" "$out/bin/node"
            ''}
            export PATH="$out/bin:$PATH"
            patchShebangs "$out/lib/node_modules/npm/bin"
            test "$(node --version)" = "v${nodeVersion}"
            test "$(npm --version)" = "12.2.3"
          '';
          trustedCA = pkgs.runCommand "devkit-trusted-ca" {
            nativeBuildInputs = [ nodeRuntime ];
          } ''
            node -e 'require("node:fs").writeFileSync("node-roots.pem", require("node:tls").rootCertificates.join("\n"))'
            node ${./scripts/nix/filter-trusted-cas.cjs} node-roots.pem "$out"
          '';
          # Git has no proxy CApath setting. A path beneath this regular file cannot
          # load, blocking HTTPS proxies before HTTP/auth; empty CAfiles can fall back.
          blockedProxyCA = pkgs.writeText "devkit-unsupported-https-proxy-ca.pem" "";
          buildTrust = {
            SSL_CERT_FILE = "${trustedCA}/ca-bundle.crt";
            SSL_CERT_DIR = "${trustedCA}/empty";
            NODE_EXTRA_CA_CERTS = "${trustedCA}/ca-bundle.crt";
            NODE_OPTIONS = "--use-openssl-ca";
            NODE_USE_SYSTEM_CA = "0";
            GIT_SSL_CAINFO = "${trustedCA}/ca-bundle.crt";
            GIT_SSL_CAPATH = "${trustedCA}/empty";
            GIT_PROXY_SSL_CAINFO = "${blockedProxyCA}/unavailable.pem";
            CURL_CA_BUNDLE = "${trustedCA}/ca-bundle.crt";
            NPM_CONFIG_CAFILE = "${trustedCA}/ca-bundle.crt";
            NIX_SSL_CERT_FILE = "${trustedCA}/ca-bundle.crt";
          };
          devkit = pkgs.bun2nix.mkDerivation {
            pname = "devkit";
            packageJson = ./package.json;
            src = ./.;

            inherit bunDeps;
            nativeBuildInputs = [
              bunRuntime
              pkgs.makeWrapper
            ] ++ pkgs.lib.optionals pkgs.stdenv.hostPlatform.isLinux [ pkgs.autoPatchelfHook ];
            # The bundled Parcel watcher needs libstdc++ even on a minimal NixOS installation.
            buildInputs = pkgs.lib.optionals pkgs.stdenv.hostPlatform.isLinux [ pkgs.stdenv.cc.cc.lib ];
            bunInstallFlags = [
              "--linker=isolated"
              "--backend=copyfile"
            ];
            dontRunLifecycleScripts = true;
            dontUseBunCheck = true;
            postBunSetInstallCacheDirPhase = ''
              export PATH=${bunRuntime}/bin:$PATH
            '';

            buildPhase = ''
              runHook preBuild

              DEVKIT_BUILD_VERSION="$version" \
                DEVKIT_BUILD_OUTDIR=dist/nix \
                ${bunRuntime}/bin/bun scripts/build/build.ts

              runHook postBuild
            '';

            installPhase = ''
              runHook preInstall

              mkdir -p "$out/lib/devkit"
              cp -R dist/nix/. "$out/lib/devkit/"
              makeWrapper ${bunRuntime}/bin/bun "$out/bin/devkit" \
                --add-flags "$out/lib/devkit/cli.js" \
                --set DEVKIT_BUNDLE_ASSET_DIR "$out/lib/devkit"

              mkdir -p "$out/share/doc/devkit"
              (cd ${self} && ${nodeRuntime}/bin/node scripts/release/distribution.cjs stage "$out/share/doc/devkit" "${self.rev or self.outPath}")
              runHook postInstall
            '';

            doInstallCheck = true;
            # The packaged browser smoke binds localhost inside the Darwin sandbox.
            __darwinAllowLocalNetworking = pkgs.stdenv.hostPlatform.isDarwin;
            nativeInstallCheckInputs = [ pkgs.git ] ++ pkgs.lib.optionals (system == "x86_64-linux") [
              pkgs.qemu-user
              pkgs.unzip
            ];
            installCheckPhase = ''
              runHook preInstallCheck
              (cd ${self} && ${nodeRuntime}/bin/node scripts/release/distribution.cjs verify "$out/share/doc/devkit" "${self.rev or self.outPath}")

              (cd ${self} && ${nodeRuntime}/bin/node scripts/release/distribution.cjs verify-runtime "${bunRuntime}/bin/bun")
              ${bunRuntime}/bin/bun scripts/build/tests/smoke-compiled-build.ts "$out/bin/devkit" "$version"

              ${pkgs.lib.optionalString (system == "x86_64-linux") ''
                mkdir -p "$TMPDIR/avx2-bun"
                unzip -q ${avx2BunArchive} -d "$TMPDIR/avx2-bun"
                ln -s ${pkgs.stdenv.cc.libc}/lib "$TMPDIR/avx2-bun/lib64"

                set +e
                BUN_JSC_useJIT=false qemu-x86_64 -L "$TMPDIR/avx2-bun" -cpu IvyBridge \
                  "$TMPDIR/avx2-bun/bun-linux-x64/bun" --version >/dev/null 2>&1
                avx2_status=$?
                set -e
                if [ "$avx2_status" -ne 132 ]; then
                  echo "QEMU compatibility check expected AVX2 Bun to exit 132, got $avx2_status" >&2
                  exit 1
                fi

                test "$(BUN_JSC_useJIT=false qemu-x86_64 -cpu IvyBridge ${bunRuntime}/bin/bun "$out/lib/devkit/cli.js" --version)" = "$version"
                BUN_JSC_useJIT=false qemu-x86_64 -cpu IvyBridge \
                  ${bunRuntime}/bin/bun "$out/lib/devkit/cli.js" --help >/dev/null
              ''}

              runHook postInstallCheck
            '';

            meta = {
              description = "A markdown-based task management CLI tool with Kanban board";
              homepage = "https://github.com/NguyenHien-8/devkit";
              changelog = "https://github.com/NguyenHien-8/devkit/releases";
              license = pkgs.lib.licenses.agpl3Only;
              mainProgram = "devkit";
            };
          };
        in
        {
          packages = {
            default = devkit;
            inherit devkit;
            relink = import ./scripts/nix/relink.nix { inherit pkgs; };
          };

          checks.development-tools = pkgs.runCommand "devkit-development-tools" (buildTrust // {
            nativeBuildInputs = [ nodeRuntime pkgs.curl pkgs.git ];
          }) ''
            node --version
            npm --version
            test -s "$SSL_CERT_FILE"
            test -d "$SSL_CERT_DIR"
            test -f "$(dirname "$GIT_PROXY_SSL_CAINFO")"
            test ! -e "$GIT_PROXY_SSL_CAINFO"
            git --version
            curl --version
            touch "$out"
          '';

          apps.default = flake-utils.lib.mkApp {
            drv = devkit;
            name = "devkit";
          };

          devShells.default = pkgs.mkShell {
            packages = [
              bunRuntime
              pkgs.bun2nix
              nodeRuntime
              pkgs.git
              pkgs.curl
            ];
          };
        }
      );
}
