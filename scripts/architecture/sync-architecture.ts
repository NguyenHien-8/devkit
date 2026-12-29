import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { parseScannerDiscovery } from "../../engines/groma/packages/scanner/src/index.ts";
import pin from "../../engines/groma/src/upstream.json";

// bun scripts/architecture/sync-architecture.ts ../groma.md [--write] [--revision=<full SHA>]
// Import only unmodified tests and discovery metadata. Review adapter changes separately.
const args = process.argv.slice(2);
const checkout = resolve(args.find((arg) => !arg.startsWith("--")) ?? "../groma.md");
const revision = args.find((arg) => arg.startsWith("--revision="))?.slice(11) ?? pin.revision;
if (!/^[a-f0-9]{40}$/.test(revision)) throw new Error("Expected a full commit SHA");
const at = (ref: string, file: string) =>
	execFileSync("git", ["-C", checkout, "show", `${ref}:${file}`], { encoding: "utf8" }).replaceAll("\r\n", "\n");
if (revision !== pin.revision) {
	const changes = execFileSync(
		"git",
		["-C", checkout, "diff", "--stat", pin.revision, revision, "--", "src", "packages", "test-bun", "plugins/scanners"],
		{ encoding: "utf8" },
	);
	console.log("Review upstream changes before integrating runtime and adapter code", changes);
}
const target = "engines/groma/";
const updates = new Map<string, string>();
function sync(file: string, content: (ref: string) => string) {
	const path = target + file;
	const current = readFileSync(path, "utf8").replaceAll("\r\n", "\n");
	const next = content(revision);
	if (current === next) return;
	if (revision !== pin.revision && current !== content(pin.revision))
		throw new Error(`Review local edits before updating ${path}`);
	updates.set(path, next);
}
const json = (value: unknown) => `${JSON.stringify(value, null, 2)}\n`;
sync("src/features/scanning/runtime/modules/official-scanners.json", (ref) =>
	json(
		pin.scanners.map((key) => {
			const {
				name,
				version,
				description,
				groma: {
					scanner: { id, discovery },
				},
			} = JSON.parse(at(ref, `plugins/scanners/${key}/package.json`));
			if (id !== key || name !== `@groma/scanner-${id}`) throw new Error(`Unexpected scanner identity for ${key}`);
			parseScannerDiscovery(discovery);
			return { name, version, description, groma: { scanner: { id, discovery } } };
		}),
	),
);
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
	if (args.includes("--write")) writeFileSync(file, content);
}
if (updates.size && !args.includes("--write")) process.exitCode = 1;
console.log(pin.scanners.length, "scanner manifests and", pin.tests.length, "upstream suites checked at", revision);
