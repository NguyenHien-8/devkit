// Optional maintenance check. Execute only a trusted, explicitly selected Git tree.
import { deepStrictEqual, ok } from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { appendFile, cp, mkdir, mkdtemp, readFile, realpath, rm, symlink } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { examples, prepareFiles } from "../../engines/groma/plugins/tests/scanner-examples.ts";
import pin from "./upstream.json";

const [checkout = "", ...args] = process.argv.slice(2);
const revision = args.find((value) => value.startsWith("--revision="))?.slice(11) ?? pin.revision;
const selected = args.filter((value) => !value.startsWith("--revision="));
const ids = selected.length ? selected : ["php", "javascript"];
if (!checkout || !/^[a-f0-9]{40}$/.test(revision) || ids.some((id) => !pin.scanners.includes(id)))
	throw new Error("Expected a trusted checkout, optional --revision=<full SHA> and scanner IDs");
const engine = path.resolve(import.meta.dir, "../../engines/groma");
const scratch = path.resolve(engine, "dist");
await mkdir(scratch, { recursive: true });
const temporary = await mkdtemp(path.join(scratch, "comparison-"));
const reference = path.join(temporary, "reference");
const load = (root: string, file: string) => import(pathToFileURL(path.join(root, file)).href);

async function extract() {
	const archive = path.join(temporary, "reference.tar");
	await mkdir(reference);
	execFileSync("git", ["-C", path.resolve(checkout), "archive", "-o", archive, revision]);
	execFileSync("tar", ["-xf", archive, "-C", reference]);
	const scope = path.join(reference, "node_modules/@groma");
	await mkdir(scope, { recursive: true });
	for (const name of ["work-source", "scanner"])
		await symlink(path.join(reference, "packages", name), path.join(scope, name), "junction");
	const manifest = JSON.parse(await readFile(path.join(reference, "package.json"), "utf8"));
	for (const name of Object.keys(manifest.dependencies)) {
		const prefix = "@groma/work-source-";
		if (name.startsWith(prefix))
			await symlink(
				path.join(reference, "plugins/work-sources", name.slice(prefix.length)),
				path.join(scope, name.slice("@groma/".length)),
				"junction",
			);
	}
	for (const id of ids) {
		const modules = `plugins/scanners/${id}/node_modules`;
		const manifest = JSON.parse(await readFile(path.join(reference, "plugins/scanners", id, "package.json"), "utf8"));
		for (const name of Object.keys({ ...manifest.dependencies, ...manifest.devDependencies })) {
			const installed = path.join(engine, modules, name);
			if (!existsSync(installed) || name === "@groma/scanner") continue;
			const link = path.join(reference, modules, name);
			await mkdir(path.dirname(link), { recursive: true });
			await symlink(await realpath(installed), link, "junction");
		}
	}
}

async function observe(id: string, upstream: boolean) {
	const tree = upstream ? reference : engine;
	const core = await load(tree, upstream ? "src/core.ts" : "src/app/core.ts");
	const selection = await load(
		tree,
		upstream ? "src/scanner/modules/selection.ts" : "src/features/scanning/runtime/modules/selection.ts",
	);
	const history = await load(tree, upstream ? "src/history/snapshots.ts" : "src/features/history/snapshots.ts");
	const directory = path.join(temporary, upstream ? "before" : "after", id);
	const root = path.join(directory, "project");
	const example = examples[id];
	ok(example, `Missing fixture for ${id}`);
	// Both implementations read the same supported OKF bundle and the same reference source.
	await cp(path.join(engine, "test/fixtures/flows"), root, { recursive: true });
	const source = path.join(reference, "test/fixtures", example);
	await cp(source, root, { recursive: true });
	// Examples with a map of their own also use the index verified by sync-architecture.
	const index = "groma/index.md";
	if (existsSync(path.join(source, index))) {
		await cp(path.join(engine, "test/fixtures", example, index), path.join(root, index));
	}
	await prepareFiles(root);
	const git = (...args: string[]) =>
		execFileSync("git", args, { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
	git("init", "-q");
	const artifact = path.join(directory, "package");
	if (upstream) {
		const builder = await load(
			tree,
			id === "csharp" ? "scripts/package-csharp-scanner.ts" : `plugins/scanners/${id}/build.ts`,
		);
		await builder.buildPackage(artifact);
	} else await cp(path.join(tree, "plugins/dist", id), artifact, { recursive: true });
	const manifest = JSON.parse(await readFile(path.join(artifact, "package.json"), "utf8"));
	const files = await selection.scannerFiles(root, manifest.groma.scanner);
	const scanner = (await load(artifact, manifest.groma.scanner.entry)).default;
	const scan = await scanner.scan(root, {}, files);
	ok(scan.files.length, `${id}: no source evidence`);
	const second = { ...scan, scanner: { ...scan.scanner, id: "second" } };
	await core.reconcileScanObservations(root, [scan, second]);
	const world = await core.loadAnnotatedArchitecture(root);
	git("add", ".");
	git(
		"-c",
		"user.name=Fixture",
		"-c",
		"user.email=fixture@example.invalid",
		"-c",
		"commit.gpgSign=false",
		"commit",
		"-qm",
		"snapshot",
	);
	const commit = git("rev-parse", "HEAD");
	const component = (await Array.fromAsync(new Bun.Glob("groma/**/components/**/*.md").scan(root))).sort()[0];
	ok(component, "Expected a component record");
	const record = path.join(root, component);
	await appendFile(record, "\nCurated ownership note.\n");
	await appendFile(path.join(root, scan.files[0].file), "\n");
	// Reconcile a subset after a source change. Authored OKF text must survive.
	const partial = await scanner.scan(root, {}, files);
	ok(partial, "Expected evidence from the remaining scanner");
	await core.reconcileScanObservations(root, [partial]);
	ok((await readFile(record, "utf8")).includes("Curated ownership note."));
	const { comparison, world: after } = await history.readComparison(root, { id: commit }, null);
	// Fixture commit IDs, absolute checkout paths and local package metadata are not model semantics.
	const result = {
		files,
		scan,
		world,
		partial,
		after,
		components: comparison.components,
		relationships: comparison.relationships,
	};
	return JSON.parse(
		JSON.stringify(result).replaceAll(JSON.stringify(root).slice(1, -1), "<root>").replaceAll(commit, "<commit>"),
	);
}

try {
	await extract();
	for (const id of ids) {
		const expected = await observe(id, true);
		deepStrictEqual(await observe(id, false), expected);
		console.log(
			"PASS",
			revision,
			id,
			expected.scan.files.length,
			"files,",
			expected.world.elements.length,
			"elements,",
			expected.world.relationships.length,
			"relationships",
		);
	}
} finally {
	await rm(temporary, { recursive: true, force: true, maxRetries: 5 });
}
