import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import engine from "../../engines/groma/package.json";
import { officialScannerCatalog } from "../../engines/groma/src/features/scanning/runtime/modules/official-catalog.ts";
import pin from "./upstream.json";

// bun scripts/architecture/sync-architecture.ts <reference-checkout> [--write] [--revision=<full SHA>]
// Compare local sources without installing or running anything from the reference checkout.
const args = process.argv.slice(2);
const reference = args.find((arg) => !arg.startsWith("--"));
if (!reference) throw new Error("Specify a local reference checkout for this optional comparison");
const checkout = resolve(reference);
const base = pin.revision;
const revision = args.find((arg) => arg.startsWith("--revision="))?.slice(11) ?? base;
if (![base, revision].every((value) => /^[a-f0-9]{40}$/.test(value))) throw new Error("Expected a full commit SHA");
const at = (ref: string, file: string) =>
	execFileSync("git", ["-C", checkout, "show", `${ref}:${file}`], { encoding: "utf8" }).replaceAll("\r\n", "\n");
const added = new Set<string>();
const obsolete = new Set<string>();
function destination(file: string) {
	const notice =
		/^plugins\/scanners\/([a-z0-9-]+)\/(?:assets\/)?(THIRD-PARTY-NOTICES\.txt|ELIXIR-GRAMMAR-NOTICE|[\w-]+\.LICENSE|upstream-licenses\.json)$/.exec(
			file,
		);
	if (notice) return `../../.github/license/scanners/${notice[1]}/${notice[2]}`;
	if (file.startsWith("patches/")) return `plugins/${file}`;
	if (file.startsWith("test-bun/") && pin.tests.includes(file.slice(9, -8)))
		return file.replace("test-bun/", "tests/upstream/");
	return file;
}

if (revision !== base) {
	const changes = execFileSync("git", ["-C", checkout, "diff", "--name-status", "-z", "-M", base, revision], {
		encoding: "utf8",
	}).split("\0");
	for (let index = 0; index < changes.length - 1; ) {
		const status = changes[index++];
		const file = changes[index++];
		if (!status || !file) throw new Error("Incomplete reference diff");
		const next = status.startsWith("R") ? changes[index++] : undefined;
		console.log(status, file, next ?? "");
		if (status === "A" || next) added.add(destination(next ?? file));
		if (status === "D" || next) obsolete.add(destination(file));
	}
}
const target = "engines/groma/";
if (!identical(readFileSync(`${target}LICENSE`), readFileSync("LICENSE")))
	throw new Error("The engine license must match the DevKit license");
const updates = new Map<string, Buffer>();
const write = args.includes("--write");
for (const file of obsolete) {
	if (!existsSync(target + file)) continue;
	console.error("Review removed or renamed reference file still present locally:", target + file);
	process.exitCode = 1;
}
if (write && process.exitCode) throw new Error("Resolve obsolete files manually before writing");
const json = (value: unknown) => `${JSON.stringify(value, null, 2)}\n`;

function identical(a: Buffer, b: Buffer) {
	if (a.equals(b)) return true;
	if (a.includes(0) || b.includes(0)) return false;
	return a.toString().replaceAll("\r\n", "\n") === b.toString().replaceAll("\r\n", "\n");
}

function sync(path: string, content: (ref: string) => string | Buffer) {
	const current = existsSync(path) ? readFileSync(path) : undefined;
	const next = Buffer.from(content(revision));
	if (current && identical(current, next)) return;
	const isNew = added.has(path.slice(target.length));
	const baseline = isNew ? undefined : Buffer.from(content(base));
	const localChange = current ? !baseline || !identical(current, baseline) : !!baseline;
	if (localChange) {
		if (baseline && identical(baseline, next)) {
			console.log("DevKit adaptation:", path);
			if (!write) process.exitCode = 1;
			return;
		}
		console.error("Three-way conflict:", path);
		if (write) throw new Error(`Review local edits before updating ${path}`);
	}
	updates.set(path, next);
}

function adapt(file: string, bytes: Buffer) {
	if (file.startsWith("test/")) return bytes;
	if (file.endsWith("/cobol/THIRD-PARTY-NOTICES.txt"))
		return bytes
			.toString()
			.replace("Groma's adapter", "DevKit's adapter")
			.replace("MIT license. The bundled @groma/scanner", "AGPL-3.0 license. The bundled @groma/scanner");
	if (/^plugins\/scanners\/[^/]+\/package\.json$/.test(file)) {
		const text = bytes.toString();
		const { license } = JSON.parse(text);
		if (license !== undefined && license !== "MIT") throw new Error(`Review changed license in ${file}`);
		return license
			? text.replace('"license": "MIT"', `"license": "${engine.license}"`)
			: text.replace('"type": "module",', `"type": "module",\n  "license": "${engine.license}",`);
	}
	if (file === "plugins/scanners/rust/native/Cargo.toml")
		return bytes.toString().replace('license = "MIT"', 'license = "AGPL-3.0-only"');
	if (!file.endsWith(".ts")) return bytes;
	const text = bytes
		.toString()
		.replaceAll("docs/scanners", "../../docs/architecture/scanners")
		.replace("proxyCreateProgram(vueTypeScript, ts.createProgram", "proxyCreateProgram(ts, ts.createProgram");
	const csharp = file === "scripts/package-csharp-scanner.ts";
	if (!csharp && !file.endsWith("/build.ts") && !file.endsWith("-package.ts")) return text;
	const manifest = csharp ? "value" : file === "plugins/scanners/rust/build.ts" ? "source" : "manifest";
	let source = text;
	if (file === "plugins/scanners/jvm-package.ts") {
		const worker = "  await buildWorker(path.join(destination, 'dist'))\n";
		const setup = `  await mkdir(destination, { recursive: true })\n${worker}`;
		const bundle = "  const built = await Bun.build({";
		if (!text.includes(setup) || !text.includes(bundle)) throw new Error(`Review JVM build order in ${file}`);
		source = text
			.replace(setup, "  // Link first so Windows can finish inspecting the new runtime while the worker compiles.\n")
			.replace(bundle, worker + bundle);
	}
	const result = source
		.replaceAll("license: 'MIT'", `license: ${manifest}.license`)
		.replace(
			/repository: \{ type: 'git', url: '[^']+', directory: 'plugins\/scanners\/(\w+)' \}/,
			"repository: scannerRepository('$1')",
		)
		.replace(/const repository = \{ type: 'git', url: '[^']+' \}/, "const repository = scannerRepository('csharp')");
	if (!result.includes("scannerRepository(")) return result;
	const base = csharp ? "../plugins/scanners/" : "../";
	return `import { scannerRepository } from '${base}package-metadata.ts'\n${result}`;
}

// Read the Git blobs directly. The index, working tree, platform line endings and
// tar reader's filename encoding must not change a worker, WASM file or Unicode path.
const entries = execFileSync(
	"git",
	[
		"-C",
		checkout,
		"ls-tree",
		"-rz",
		revision,
		"--",
		"plugins/scanners",
		"test/fixtures",
		"scripts/package-csharp-scanner.ts",
		"patches/typescript@7.1.2.patch",
		"LICENSE",
	],
	{ encoding: "utf8" },
)
	.split("\0")
	.filter(Boolean)
	.map((entry) => {
		const match = /^100(?:644|755) blob ([a-f0-9]+)\t(.+)$/.exec(entry);
		if (!match?.[1] || !match[2]) throw new Error(`Unsupported Git entry: ${entry}`);
		return { id: match[1], file: match[2] };
	});
const objects = execFileSync("git", ["-C", checkout, "cat-file", "--batch"], {
	input: entries.map((entry) => `${entry.id}\n`).join(""),
	maxBuffer: 128 * 1024 * 1024,
});
let offset = 0;
// A reviewed refactor can span several files. Bind each adaptation to both its reference
// blob and its local source so a change on either side requires a new review, even with --write.
const adapted = new Map<string, string>(Object.entries(pin.scannerAdaptations));
for (const { id, file } of entries) {
	const headerEnd = objects.indexOf(10, offset);
	const [oid, type, length] = objects.toString("ascii", offset, headerEnd).split(" ");
	const end = headerEnd + 1 + Number(length);
	if (oid !== id || type !== "blob" || objects[end] !== 10) throw new Error(`Incomplete Git object: ${file}`);
	const bytes = objects.subarray(headerEnd + 1, end);
	offset = end + 1;
	if (file.includes("\\") || file.split("/").includes("..") || file.startsWith("/"))
		throw new Error(`Unsafe path: ${file}`);
	// The retired conversion suite has no fixtures in the supported record format.
	if (file.startsWith("test/fixtures/drafts-1.0.0/")) continue;
	// The Rust notice generator was retired. A changed reference still requires review.
	if (file === "plugins/scanners/rust/notices.ts") {
		if (!identical(bytes, Buffer.from(at(base, file)))) throw new Error("Review the changed Rust notice generator");
		continue;
	}
	if (file === "LICENSE") {
		if (!identical(bytes, Buffer.from(at(base, "LICENSE"))))
			throw new Error("Review the license change in the reference checkout");
		continue;
	}
	const dest = destination(file);
	// Fixture indexes are DevKit-owned. Compare the rest against the reference, never rewrite a version.
	if (file.startsWith("test/fixtures/") && file.endsWith("/groma/index.md")) {
		const current = readFileSync(target + dest, "utf8").replaceAll("\r\n", "\n");
		const reference = bytes.toString("utf8").replaceAll("\r\n", "\n");
		if (
			!/^okf_version: "0\.3"$/m.test(current) ||
			current.replace(/^okf_version: "0\.3"$/m, "") !== reference.replace(/^okf_version: "0\.[23]"$/m, "")
		) {
			throw new Error(`Review reference fixture index: ${file}`);
		}
		continue;
	}
	const reviewed = adapted.get(file);
	if (reviewed) {
		const local = readFileSync(target + dest, "utf8").replaceAll("\r\n", "\n");
		const digest = createHash("sha256").update(`${id}\0${local}`).digest("hex");
		if (digest !== reviewed) throw new Error(`Review changed scanner adaptation: ${file}`);
		adapted.delete(file);
		continue;
	}
	const next = adapt(file, bytes);
	sync(target + dest, (ref) =>
		ref === revision
			? next
			: adapt(file, execFileSync("git", ["-C", checkout, "show", `${ref}:${file}`], { maxBuffer: 32 * 1024 * 1024 })),
	);
}
if (adapted.size) throw new Error(`Missing adapted scanner sources: ${[...adapted.keys()].join(", ")}`);
const scanners = entries
	.map((entry) => entry.file)
	.filter((name) => /^plugins\/scanners\/[^/]+\/package\.json$/.test(name))
	.map((name) => name.split("/")[2])
	.sort();
if (
	json(scanners) !== json(officialScannerCatalog.map((s) => s.id).sort()) ||
	json(scanners) !== json([...pin.scanners].sort())
)
	throw new Error("Review scanner additions or removals and update the catalog and classification first");

function experimentalIds(index: string) {
	return Array.from(index.matchAll(/\(experimental\)\]\(([\w-]+)\/index\.md\)/g), (match) => match[1]).sort();
}
const expected = json([...pin.experimental].sort());
if (
	json(experimentalIds(at(revision, "docs/scanners/index.md"))) !== expected ||
	json(experimentalIds(readFileSync("docs/architecture/scanners/index.md", "utf8"))) !== expected
)
	throw new Error("Review experimental scanner classifications in the pin and scanner documentation");

const suites = execFileSync("git", ["-C", checkout, "ls-tree", "-r", "--name-only", revision, "test-bun", "test"], {
	encoding: "utf8",
})
	.split(/\r?\n/)
	.flatMap((file) => /^test(?:-bun)?\/([^/]+)\.test\.ts$/.exec(file)?.slice(1) ?? []);
const local = new Set(
	["tests", "plugins/tests"]
		.flatMap((dir) => [...new Bun.Glob("**/*.test.ts").scanSync({ cwd: target + dir })])
		.map((file) => file.replaceAll("\\", "/").split("/").at(-1)?.replace(".test.ts", "")),
);
const excluded = suites.filter((name) => !local.has(name)).sort();
// Resolve the reference adapter from the selected Git tree without loading its package.
const prefix = "@groma/work-source-";
const providers = Object.keys(JSON.parse(at(revision, "package.json")).dependencies).filter((name) =>
	name.startsWith(prefix),
);
if (providers.length !== 1 || !providers[0]) throw new Error("Review reference work source adapters");
const provider = providers[0].slice(prefix.length);
const expectedExcluded = pin.excludedSuites.map((name) => name.replace(/^work-source\//, `${provider}-`));
if (json(excluded) !== json(expectedExcluded.sort()))
	throw new Error(`Review upstream test coverage: ${excluded.join(", ")}`);

for (const name of pin.tests)
	sync(`${target}tests/upstream/${name}.test.ts`, (ref) =>
		at(ref, `test-bun/${name}.test.ts`)
			.replaceAll("@groma/work-source", "@devkit/work-source")
			.replaceAll("from './helpers.ts'", "from '../support/helpers.ts'")
			.replaceAll("../src/types.ts", "../../src/features/model/types.ts")
			.replaceAll("../src/work/", "../../src/features/work/")
			.replaceAll("../src/sheet/", "../../src/features/visualization/layout/")
			.replaceAll("../src/viewers/web/work/", "../../src/features/work/web/work/")
			.replaceAll("../src/viewers/web/iso/", "../../src/features/visualization/web/iso/"),
	);
sync(
	"scripts/architecture/upstream.json",
	(ref) => `${JSON.stringify({ ...pin, scannerHost: JSON.parse(at(ref, "package.json")).version }, null, "\t")}\n`,
);
for (const [file, content] of updates) {
	console.log(file);
	if (write) {
		mkdirSync(dirname(file), { recursive: true });
		writeFileSync(file, content);
	}
}
if (updates.size && !write) process.exitCode = 1;
console.log(
	scanners.length,
	"scanners,",
	entries.length,
	"reference files,",
	suites.length - excluded.length,
	"mapped suites,",
	pin.tests.length,
	"content-checked suites at",
	revision,
);
