// Distribution only. Never import this from a compiler, exporter, scanner or application.
const { execFileSync } = require("node:child_process");
const { createHash } = require("node:crypto");
const { createReadStream, lstatSync, readFileSync, readdirSync, writeFileSync } = require("node:fs");
const { join, resolve } = require("node:path");
const { productVersion } = require("./product-version.cjs");

const archive = ".github/license";
const filename = "DEVKIT-NOTICES.txt";
const engine = "engines/groma";
const plugins = `${engine}/plugins`;
const scanners = `${plugins}/scanners`;
const repo = "https://github.com/NguyenHien-8/devkit";

function regularFile(path) {
	if (!lstatSync(path).isFile()) throw new Error(`Expected a regular file: ${path}`);
	return readFileSync(path);
}

function text(path) {
	const value = new TextDecoder("utf-8", { fatal: true }).decode(regularFile(path)).replaceAll("\r\n", "\n");
	if (!value.trim() || value.includes("\0")) throw new Error(`Invalid distribution input: ${path}`);
	return value;
}

function list(dir) {
	if (!lstatSync(dir).isDirectory()) throw new Error(`Invalid archive directory: ${dir}`);
	return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
		const path = `${dir}/${entry.name}`;
		return entry.isDirectory() ? list(path) : [path];
	});
}

function inputs() {
	const manifests = [
		"package.json",
		`${engine}/package.json`,
		`${plugins}/package.json`,
		`${engine}/packages/scanner/package.json`,
		`${engine}/packages/work-source/package.json`,
	];
	const ids = JSON.parse(text("scripts/architecture/upstream.json")).scanners;
	for (const id of ids) {
		if (!/^[a-z0-9]+$/.test(id)) throw new Error("Invalid scanner ID");
		manifests.push(`${scanners}/${id}/package.json`);
	}
	for (const file of manifests) {
		if (JSON.parse(text(file)).license !== "AGPL-3.0") throw new Error(`Unexpected DevKit license in ${file}`);
	}
	if (text("LICENSE") !== text(`${engine}/LICENSE`)) throw new Error("Engine and DevKit terms differ");
	return [
		"LICENSE",
		...manifests,
		...list("patches"),
		".github/actions/qualify-scanners/action.yml",
		"bun.lock",
		"bun.nix",
		".node-version",
		"flake.nix",
		"scripts/nix/relink.nix",
		"flake.lock",
		"scripts/ci/install-scanner-swift.ps1",
		`${plugins}/bun.lock`,
		"scripts/build/prepare-bun-runtime.cjs",
		`${scanners}/go/worker/go.mod`,
		`${scanners}/go/worker/go.sum`,
		`${scanners}/csharp/dotnet/packages.lock.json`,
		`${scanners}/dart/worker/pubspec.lock`,
		`${scanners}/rust/native/Cargo.lock`,
		`${scanners}/rust/native/Cargo.toml`,
		...ids.map((id) =>
			id === "csharp" ? `${engine}/scripts/package-csharp-scanner.ts` : `${scanners}/${id}/build.ts`,
		),
		...list("src/app/web/fonts"),
		...list(`${engine}/src/features/visualization/web/atoms/fonts`).filter((file) => file.endsWith(".ttf")),
		...[
			"ada/assets/tree-sitter-ada",
			"blood/assets/tree-sitter-blood",
			"c/grammar/tree-sitter-c",
			"cpp/grammar/tree-sitter-cpp",
			"mojo/grammar/tree-sitter-mojo",
			"mql5/assets/tree-sitter-mql5",
		].map((name) => `${scanners}/${name}.wasm`),
		...list(archive).filter((file) => file !== `${archive}/SHA256SUMS`),
	].sort();
}

// Emit a candidate for manual diff review. Never refresh the approved list while staging.
function inventory() {
	return inputs()
		.map((file) => {
			const bytes = /\.(ttf|woff2|wasm)$/.test(file) ? regularFile(file) : text(file);
			return `${createHash("sha256").update(bytes).digest("hex")}  ${file}\n`;
		})
		.join("");
}

function checkRevision(revision) {
	if (execFileSync("git", ["rev-parse", "HEAD"], { encoding: "utf8" }).trim() !== revision)
		throw new Error("Distribution revision differs from checkout");
}
function notices(revision) {
	const localSource = /^\/nix\/store\/[a-z0-9]{32}-source$/.test(revision) && process.cwd() === revision;
	if (!localSource && !/^[a-f0-9]{40}$/.test(revision)) throw new Error("Supply the full DevKit source commit");
	const approved = text(`${archive}/SHA256SUMS`);
	if (inventory() !== approved)
		throw new Error("Distribution inventory changed. Review component notices and locked inputs before packaging.");
	const header = [
		`DevKit v${productVersion()} — AGPL-3.0`,
		...(localSource
			? [
					`Local Nix source including build scripts and history notes: ${revision}`,
					"For local use. Repackage from a committed revision before distribution.",
				]
			: [
					`Corresponding source, build scripts and changes: ${repo}/tree/${revision}`,
					`Download: ${repo}/archive/${revision}.tar.gz`,
					`Build and relinking instructions: ${repo}/blob/${revision}/.github/license/README.md`,
					`Changes and dated history: ${repo}/commits/${revision}`,
				]),
		"Standalone DevKit uses Bun with JavaScriptCore (GNU Library GPL 2) and TinyCC (GNU Lesser GPL 2.1).",
		"Their terms cover these libraries and their use. See runtimes/WebKit.txt and runtimes/Native.txt below.",
		"You may modify the work for your own use and reverse engineer it to debug such modifications.",
		"Obtain DEVKIT-RELINK.tar.gz alongside the executable, or use the matching Nix relink output.",
		"The Nix program runs on a separate Bun package. Static sites do not include that runtime.",
		"This distribution includes modified software. Third-party terms remain in force.",
		"No warranty. See the terms below.",
	].join("\n");
	const files = approved
		.trimEnd()
		.split("\n")
		.map((line) => line.slice(66))
		.filter((file) => file === "LICENSE" || file.startsWith(`${archive}/`));
	const shared = new Map();
	for (const file of files) {
		const terms = text(file);
		shared.set(terms, [...(shared.get(terms) ?? []), file]);
	}
	return [header, ...Array.from(shared, ([terms, paths]) => `----- ${paths.join(", ")} -----\n\n${terms}`)].join(
		"\n\n",
	);
}

function runtimePins() {
	return JSON.parse(text(`${archive}/runtimes/relink.json`));
}

// Inspect only the freshly built host binary, never a downloaded artifact in the publisher.
function verifyRuntime(executable) {
	const { bun } = runtimePins();
	const actual = execFileSync(resolve(executable), ["-e", "console.log(Bun.version, Bun.revision)"], {
		env: { ...process.env, BUN_BE_BUN: "1" },
		encoding: "utf8",
	}).trim();
	if (actual !== `${bun.version} ${bun.rev}`)
		throw new Error(`Bun runtime differs from the corresponding source: ${actual}`);
}

async function verifyRelink(directory) {
	const file = join(directory, "DEVKIT-RELINK.tar.gz");
	if (!lstatSync(file).isFile()) throw new Error("Expected a regular relinking archive");
	const hash = createHash("sha256");
	for await (const chunk of createReadStream(file)) hash.update(chunk);
	if (hash.digest("hex") !== runtimePins().sha256) throw new Error("Incorrect or incomplete runtime relinking sources");
}

function distribute(mode, directory, revision) {
	if (!["stage", "verify"].includes(mode) || !lstatSync(directory).isDirectory())
		throw new Error("Expected stage or verify and a distribution directory");
	const file = join(directory, filename);
	const expected = Buffer.from(notices(revision));
	if (mode === "stage") writeFileSync(file, expected, { flag: "wx" });
	if (!regularFile(file).equals(expected))
		throw new Error(`Incomplete, altered or stale distribution notices: ${file}`);
}

if (require.main === module) {
	const [mode, dir, revision] = process.argv.slice(2);
	if (mode === "inventory") process.stdout.write(inventory());
	else if (mode === "verify-runtime") verifyRuntime(dir);
	else {
		if (!process.cwd().startsWith("/nix/store/")) checkRevision(revision);
		if (mode === "verify-relink")
			verifyRelink(dir).catch((error) => {
				console.error(error.message);
				process.exitCode = 1;
			});
		else distribute(mode, resolve(dir), revision);
	}
}
module.exports = { checkRevision, distribute, filename, inventory, notices, verifyRelink, verifyRuntime };
