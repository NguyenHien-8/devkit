import { randomUUID } from "node:crypto";
import { link, lstat, mkdir, mkdtemp, readdir, rename, rm, unlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import tailwind from "bun-plugin-tailwind";
import { architectureAssets } from "../../engines/groma/scripts/build.ts";
import { distributionNotices } from "../../shared/distribution-notices.ts";
import { productVersion } from "../release/product-version.cjs";

const version = productVersion();
const notices = distributionNotices(process.argv.includes("--distribution"));
if (process.env.DEVKIT_BUILD_VERSION !== undefined && process.env.DEVKIT_BUILD_VERSION !== version) {
	throw new Error(`DEVKIT_BUILD_VERSION must match DevKit ${version}`);
}
const outfile = process.env.DEVKIT_BUILD_OUTFILE ?? "dist/devkit";
const outdir = process.env.DEVKIT_BUILD_OUTDIR;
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

const localWindows = !outdir && !target && process.platform === "win32" && outfile === "dist/devkit";
const staged = localWindows ? join(outputDirectory, `devkit-${randomUUID()}.exe`) : undefined;
const packed = outdir ?? (await mkdtemp(join(tmpdir(), "devkit-build-")));
try {
	const assets = await architectureAssets(packed);
	const result = await Bun.build({
		entrypoints: [
			"src/app/cli.ts",
			"engines/groma/src/features/validation/architecture-findings-worker.ts",
			"engines/groma/src/features/scanning/runtime/scan-thread-worker.ts",
		],
		naming: { entry: "[name].[ext]" },
		target: "bun",
		minify: true,
		// Native builds otherwise turn the Markdown in AGENTS.md and the CLI guides into HTML.
		loader: { ".md": "text" },
		define: {
			DEVKIT_ASSET_BUNDLE: "true",
			DEVKIT_DISTRIBUTION_NOTICES: JSON.stringify(notices),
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
						outfile: staged ?? outfile,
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
	if (staged) await publishWindowsBuild(staged, "dist/devkit.exe");
	if (!outdir) {
		console.log(`Built ${outfile} for ${target ?? hostTarget} with bytecode and scanner runtime`);
	}
} finally {
	if (staged) await rm(staged, { force: true });
	if (!outdir) await rm(packed, { recursive: true, force: true });
}

// Windows can rename a running executable but cannot replace or delete its image.
// Keep the previous image until its process exits. Only retire our default local build.
async function publishWindowsBuild(staged: string, destination: string) {
	try {
		await rename(staged, destination);
	} catch (error) {
		const code = (error as NodeJS.ErrnoException).code;
		if (code !== "EPERM" && code !== "EACCES") throw error;
		const current = await lstat(destination);
		if (!current.isFile() || !(current.mode & 0o200)) throw error;

		const previous = `${destination}.${randomUUID()}.backup`;
		await rename(destination, previous);
		try {
			// Claim the vacated name without overwriting another concurrent build.
			await link(staged, destination);
		} catch (publishError) {
			await link(previous, destination).catch(() => console.error(`Previous executable preserved at ${previous}`));
			throw publishError;
		}
		await rename(previous, `${previous}.retired`).catch(() =>
			console.warn(`Previous executable preserved at ${previous}`),
		);
		console.log("Restart running DevKit instances to use the new build.");
	}

	// A mapped image may still be locked. Reclaim it on a later successful build.
	for (const name of await readdir(dirname(destination))) {
		if (!/^devkit\.exe\.[0-9a-f-]{36}\.backup\.retired$/.test(name)) continue;
		await unlink(join(dirname(destination), name)).catch((error: NodeJS.ErrnoException) => {
			if (error.code !== "EPERM" && error.code !== "EACCES" && error.code !== "ENOENT") console.warn(error);
		});
	}
}
