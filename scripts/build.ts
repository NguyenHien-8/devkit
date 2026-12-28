import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import tailwind from "bun-plugin-tailwind";
import { architectureAssets } from "../engines/groma/scripts/build.ts";

type PackageJson = {
	version: string;
};

const packageJson = (await Bun.file("package.json").json()) as PackageJson;
const outfile = process.env.DEVKIT_BUILD_OUTFILE ?? "dist/devkit";
const outdir = process.env.DEVKIT_BUILD_OUTDIR;
const version = process.env.DEVKIT_BUILD_VERSION ?? packageJson.version;
const target = process.env.DEVKIT_BUILD_TARGET;
const executablePath = process.env.DEVKIT_BUILD_EXECUTABLE_PATH;
if (!outdir && target && !executablePath) {
	throw new Error("Cross-target builds require a checksum-verified DEVKIT_BUILD_EXECUTABLE_PATH");
}
const hostTarget = `bun-${process.platform === "win32" ? "windows" : process.platform}-${process.arch}`;
// Scanner WASM needs the JIT, and scanner setup invokes Bun's embedded CLI via BUN_BE_BUN.
const outputDirectory = outdir ?? dirname(outfile);

if (outputDirectory !== ".") {
	await mkdir(outputDirectory, { recursive: true });
}

const packed = outdir ?? (await mkdtemp(join(tmpdir(), "devkit-build-")));
try {
	const assets = await architectureAssets(packed);
	const result = await Bun.build({
		entrypoints: [
			"src/cli.ts",
			"engines/groma/src/architecture-findings-worker.ts",
			"engines/groma/src/scanner/scan-thread-worker.ts",
		],
		naming: { entry: "[name].[ext]" },
		target: "bun",
		minify: true,
		// Native builds otherwise turn the Markdown in AGENTS.md and the CLI guides into HTML.
		loader: { ".md": "text" },
		define: {
			DEVKIT_ASSET_BUNDLE: "true",
			...(outdir
				? {
						DEVKIT_JS_BUNDLE: "true",
						"process.platform": JSON.stringify(process.platform),
						"process.arch": JSON.stringify(process.arch),
					}
				: {}),
			"process.env.OPENTUI_LIBC": JSON.stringify("glibc"),
			__EMBEDDED_VERSION__: JSON.stringify(version),
			"process.env.NODE_ENV": JSON.stringify("production"),
		},
		plugins: [tailwind],
		features: ["embedded-browser"],
		// Keep architecture and terminal modules lazy for JS bundles used by Nix and CLI tests.
		...(outdir
			? { outdir, splitting: true }
			: {
					format: "esm",
					bytecode: true,
					compile: {
						assets,
						trim: { allow: ["cli"], remove: ["aot", "check", "fmt", "lint"] },
						outfile,
						autoloadBunfig: false,
						autoloadDotenv: false,
						autoloadPackageJson: true,
						autoloadTsconfig: false,
						...(executablePath ? { executablePath } : {}),
						...(target ? { target: target as Bun.Build.CompileTarget } : {}),
					},
				}),
		throw: false,
	});

	if (!result.success) {
		for (const log of result.logs) {
			console.error(log);
		}
		throw new Error("DevKit build failed");
	}
	if (!outdir) {
		console.log(`Built ${outfile} for ${target ?? hostTarget} with bytecode and scanner runtime`);
	}
} finally {
	if (!outdir) await rm(packed, { recursive: true, force: true });
}
