import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { officialScannerCatalog } from "../../engines/groma/src/features/scanning/runtime/modules/official-catalog.ts";
import pin from "../../engines/groma/src/upstream.json";

// bun scripts/architecture/sync-architecture.ts ../groma.md [--write] [--revision=<full SHA>]
// Compare pinned sources without installing or running anything from the reference checkout.
const args = process.argv.slice(2);
const checkout = resolve(args.find((arg) => !arg.startsWith("--")) ?? "../groma.md");
const revision = args.find((arg) => arg.startsWith("--revision="))?.slice(11) ?? pin.revision;
if (!/^[a-f0-9]{40}$/.test(revision)) throw new Error("Expected a full commit SHA");
const at = (ref: string, file: string) =>
	execFileSync("git", ["-C", checkout, "show", `${ref}:${file}`], { encoding: "utf8" }).replaceAll("\r\n", "\n");
if (revision !== pin.revision) {
	const changes = execFileSync(
		"git",
		[
			"-C",
			checkout,
			"diff",
			"--stat",
			pin.revision,
			revision,
			"--",
			"src",
			"packages",
			"test",
			"test-bun",
			"plugins/scanners",
			"scripts",
			"docs/scanners",
		],
		{ encoding: "utf8" },
	);
	console.log("Review upstream changes before integrating runtime and adapter code", changes);
}
const target = "engines/groma/";
const updates = new Map<string, Buffer>();
const write = args.includes("--write");
const json = (value: unknown) => `${JSON.stringify(value, null, 2)}\n`;

function identical(a: Buffer, b: Buffer) {
	if (a.equals(b)) return true;
	if (a.includes(0) || b.includes(0)) return false;
	return a.toString().replaceAll("\r\n", "\n") === b.toString().replaceAll("\r\n", "\n");
}

function sync(file: string, content: (ref: string) => string | Buffer) {
	const path = target + file;
	const current = existsSync(path) ? readFileSync(path) : undefined;
	const next = Buffer.from(content(revision));
	if (current && identical(current, next)) return;
	if (write && current && !identical(current, Buffer.from(content(pin.revision))))
		throw new Error(`Review local edits before updating ${path}`);
	updates.set(path, next);
}

// Keep compiler inputs including WASM, grammar licenses and worker lockfiles byte-for-byte.
// Only package resource locations and the isolated Volar TypeScript peer differ.
function adapt(file: string, bytes: Buffer) {
	if (!file.endsWith(".ts") || file.startsWith("test/")) return bytes;
	return bytes
		.toString()
		.replaceAll("docs/scanners", "../../docs/architecture/scanners")
		.replaceAll("../../../LICENSE'", "../../LICENSE'")
		.replaceAll("root, 'LICENSE'", "root, 'plugins/LICENSE'")
		.replaceAll("repository, 'LICENSE'", "repository, 'plugins/LICENSE'")
		.replace("proxyCreateProgram(vueTypeScript, ts.createProgram", "proxyCreateProgram(ts, ts.createProgram");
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
for (const { id, file } of entries) {
	const headerEnd = objects.indexOf(10, offset);
	const [oid, type, length] = objects.toString("ascii", offset, headerEnd).split(" ");
	const end = headerEnd + 1 + Number(length);
	if (oid !== id || type !== "blob" || objects[end] !== 10) throw new Error(`Incomplete Git object: ${file}`);
	const bytes = objects.subarray(headerEnd + 1, end);
	offset = end + 1;
	if (file.includes("\\") || file.split("/").includes("..") || file.startsWith("/"))
		throw new Error(`Unsafe path: ${file}`);
	const dest = file === "LICENSE" || file.startsWith("patches/") ? `plugins/${file}` : file;
	const next = adapt(file, bytes);
	sync(dest, (ref) =>
		ref === revision
			? next
			: adapt(file, execFileSync("git", ["-C", checkout, "show", `${ref}:${file}`], { maxBuffer: 32 * 1024 * 1024 })),
	);
}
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
if (json(excluded) !== json([...pin.excludedSuites].sort()))
	throw new Error(`Review upstream test coverage: ${excluded.join(", ")}`);

for (const name of pin.tests)
	sync(`tests/upstream/${name}.test.ts`, (ref) =>
		at(ref, `test-bun/${name}.test.ts`)
			.replaceAll("@groma/work-source", "@devkit/work-source")
			.replaceAll("from './helpers.ts'", "from '../support/helpers.ts'")
			.replaceAll("../src/types.ts", "../../src/features/model/types.ts")
			.replaceAll("../src/work/", "../../src/features/work/")
			.replaceAll("../src/sheet/", "../../src/features/visualization/layout/")
			.replaceAll("../src/viewers/web/work/", "../../src/features/work/web/work/")
			.replaceAll("../src/viewers/web/iso/", "../../src/features/visualization/web/iso/"),
	);
sync("src/upstream.json", (ref) =>
	json({ ...pin, revision: ref, scannerHost: JSON.parse(at(ref, "package.json")).version }),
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
	"pinned files,",
	suites.length - excluded.length,
	"mapped suites,",
	pin.tests.length,
	"content-checked suites at",
	revision,
);
