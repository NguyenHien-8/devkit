import { ok } from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { appendFileSync, existsSync, realpathSync } from "node:fs";
import { cp, mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { removeOnceUnlocked } from "../../engines/groma/plugins/tests/package-cleanup.ts";
import { examples, prepareFiles } from "../../engines/groma/plugins/tests/scanner-examples.ts";
import { loadAnnotatedArchitecture } from "../../engines/groma/src/app/core.ts";
import { previewRepository } from "../../engines/groma/src/features/scanning/scanner.ts";
import { readGromaConfig, writeGromaConfig } from "../../engines/groma/src/infrastructure/config.ts";
import { runScannerTests, scannerTestPlan } from "./scanner-tests.ts";
import pin from "./upstream.json";

const plugins = path.resolve(import.meta.dir, "../../engines/groma/plugins");
const packages = path.join(plugins, "dist");
// macOS exposes /private/var through /var. Create physical checkouts as required by scan storage.
const temporary = realpathSync.native(tmpdir());

export function affected(files: string[] | undefined, platform = `${process.platform}-${process.arch}`) {
	const supported = pin.scanners.filter((id) => id !== "swift" || platform !== "darwin-x64");
	if (!files) return supported;
	const selected = new Set<string>();
	for (const file of files) {
		const scanner = /^engines\/groma\/plugins\/scanners\/([^/]+)\//.exec(file)?.[1];
		if (scanner && pin.scanners.includes(scanner)) {
			selected.add(scanner);
			continue;
		}
		if (
			file === "engines/groma/package.json" ||
			file === "engines/groma/src/shared/require-value.ts" ||
			file === "scripts/ci/test-suites.ts" ||
			file.startsWith("engines/groma/src/features/settings/plugins/")
		)
			return supported;
		if (file === "engines/groma/src/shared/display-name.ts") selected.add("typescript");
		else if (file === "engines/groma/src/shared/repository-path.ts") {
			for (const id of ["angular", "react", "rust", "vue"]) selected.add(id);
		} else if (file === "scripts/ci/install-scanner-swift.ps1") selected.add("swift");
		else if (file.startsWith("engines/groma/scripts/package-csharp")) selected.add("csharp");
		else if (/^engines\/groma\/plugins\/scanners\/jvm-/.test(file)) {
			for (const id of ["java", "kotlin", "scala", "cobol"]) selected.add(id);
		} else if (
			/^(engines\/groma\/(plugins|packages\/scanner|test\/fixtures|src\/features\/scanning)\/|scripts\/architecture\/|\.github\/actions\/qualify-scanners\/|\.github\/workflows\/(ci|release)\.yml|bun\.lock|package\.json)/.test(
				file,
			)
		)
			return supported;
	}
	return supported.filter((id) => selected.has(id));
}

export function selectedScanners(base: string | undefined) {
	const files =
		base && /^[a-f0-9]{40}$/.test(base) && !/^0+$/.test(base)
			? execFileSync("git", ["diff", "--no-renames", "--name-only", "-z", base, "HEAD"], { encoding: "utf8" }).split(
					"\0",
				)
			: undefined;
	return affected(files);
}
function plan() {
	const ids = selectedScanners(process.env.SCANNER_BASE);
	console.log("Scanner qualification:", ids.join(", ") || "no affected packages");
	ok(process.env.GITHUB_OUTPUT);
	appendFileSync(process.env.GITHUB_OUTPUT, `ids=${ids.join(" ")}\nlist=${JSON.stringify(ids)}\n`);
}

async function smoke(binary: string, id: string) {
	const root = await mkdtemp(path.join(temporary, "devkit-scanner-"));
	const env = { ...process.env, DEVKIT_SCANNER_DIR: packages, DEVKIT_CWD: root };
	try {
		await cp(path.join(plugins, "../test/fixtures/empty-project"), root, { recursive: true });
		const example = examples[id];
		ok(example, `Missing fixture for ${id}`);
		await cp(path.join(plugins, "../test/fixtures", example), root, { recursive: true });
		await prepareFiles(root);
		execFileSync("git", ["init", "-q"], { cwd: root });
		await writeGromaConfig(root, { workSources: [], scanners: [], automaticUpdates: false });
		const run = (...args: string[]) =>
			execFileSync(binary, ["architecture", ...args], { cwd: root, env, stdio: "inherit" });
		ok(existsSync(path.join(packages, id, "package.json")), `Missing ${id} host package`);
		run("plugin", "add", `@groma/scanner-${id}`);
		const scanner = (await readGromaConfig(root)).scanners[0];
		ok(scanner?.id === id && path.resolve(root, scanner.source) === path.join(packages, id), "Expected host package");
		const report = execFileSync(binary, ["architecture", "scan"], { cwd: root, env, encoding: "utf8" });
		console.log(report);
		ok(!report.includes("(saved scanner data kept)"), report);
		// Single-file libraries require an explicit ownership decision. Only approve evidence
		// reported by the executable, then verify that a second compiled scan retains it.
		const unassigned = Array.from(report.matchAll(/^unassigned: (.+)$/gm), (match) => match[1] as string);
		if (unassigned.length) {
			const plan = await previewRepository(root);
			ok(!plan.preview.failures.length, plan.preview.failures.join("\n"));
			const parent = plan.preview.targets.find((target) => target.kind === "system")?.id;
			const grouped = await plan.assign({ parent, title: `${id} example`, files: unassigned });
			await grouped.apply();
			run("scan");
		}
		const world = await loadAnnotatedArchitecture(root);
		ok(
			world.elements.some((item) => item.code?.some((reference) => reference.scanner === id)),
			`${id} did not record code ownership`,
		);
	} finally {
		await removeOnceUnlocked(root);
	}
}

async function qualify(binary: string, ids: string[]) {
	const host = `${process.platform}-${process.arch}`;
	const paired = process.env.DEVKIT_TEST_FULL_PROFILE === "1";
	const passes = scannerTestPlan(ids, host, paired);
	const env = {
		...process.env,
		TMPDIR: temporary,
		GROMA_TEST_PACKAGES: packages,
		GROMA_TEST_GO: "go",
		GROMA_TEST_RUST: path.join(
			packages,
			"rust/dist/bin",
			`${process.platform}-${process.arch}`,
			process.platform === "win32" ? "groma-rust-scanner.exe" : "groma-rust-scanner",
		),
		...Object.fromEntries(ids.map((id) => [`GROMA_TEST_${id.toUpperCase()}_PACKAGE`, path.join(packages, id)])),
	};
	const run = (...args: string[]) => execFileSync(process.execPath, args, { cwd: plugins, env, stdio: "inherit" });
	run("run", "build", ...ids);
	if (ids.includes("csharp")) run("run", "test:csharp");
	await runScannerTests(
		passes,
		run,
		paired && host === "linux-x64" ? process.env.DEVKIT_SCANNER_COVERAGE_DIR : undefined,
		ids,
	);
	for (const id of ids) await smoke(path.resolve(binary), id);
}

if (import.meta.main) {
	const onlySmoke = process.argv[2] === "--smoke";
	const [command, ...ids] = process.argv.slice(onlySmoke ? 3 : 2);
	if (command === "--plan") plan();
	else if (!command || !ids.length || ids.some((id) => !pin.scanners.includes(id)))
		throw new Error("Expected binary and scanner IDs");
	else if (onlySmoke) for (const id of ids) await smoke(path.resolve(command), id);
	else await qualify(command, ids);
}
