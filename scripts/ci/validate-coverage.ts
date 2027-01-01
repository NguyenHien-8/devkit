import { deepStrictEqual, equal, ok } from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { appendFile, mkdir, realpath, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import policy from "../../devkit/quality.json";
import { aggregateCoverage, type Measurement } from "../../src/features/code-quality/domain/campaign.ts";
import {
	compatibleLines,
	coverageReport,
	type LineMap,
	outsideCheckout,
	source,
} from "../../src/features/code-quality/domain/coverage.ts";
import {
	modelVersion,
	readCoverage,
	readers,
	validateLocations,
} from "../../src/features/code-quality/domain/coverage-readers.ts";
import { coverageInventory, packageOf, sourceInventory } from "../../src/features/code-quality/domain/inventory.ts";
import { successfulJUnit, validateJUnit } from "../../src/features/code-quality/domain/junit.ts";
import { test } from "../../src/features/code-quality/providers/javascript.ts";
import { artifact, sha256 } from "../../src/features/code-quality/services/artifact.ts";
import { streamLcov } from "../../src/features/code-quality/services/lcov-stream.ts";
import { sourcePaths } from "../../src/features/code-quality/services/scope.ts";
import { selectedScanners } from "../architecture/qualify-scanners.ts";
import { scannerTestPlan } from "../architecture/scanner-tests.ts";
import pin from "../architecture/upstream.json";
import { campaignDirectory, ciContext } from "./coverage-context.ts";
import { type TestPass, testPlan } from "./run-ci-tests.ts";
import { toolingSelection, validateToolingEvents } from "./tooling-coverage.ts";

async function checked(path: string, hash: string) {
	const report = await artifact(path);
	equal(sha256(report), hash, "Native artifact digest mismatch");
	return report;
}
export async function verifyProfile(
	root: string,
	directory: string,
	plan: TestPass[],
	inventory: ReturnType<typeof sourceInventory>["files"],
	context: ReturnType<typeof ciContext>,
) {
	const summary = JSON.parse(await artifact(join(directory, "summary.json")));
	equal(summary.schemaVersion, 1);
	equal(summary.profile, "full");
	equal(summary.plan, sha256(JSON.stringify(plan)));
	equal(summary.bun, Bun.version);
	deepStrictEqual(summary.context, context);
	deepStrictEqual(summary.finalContext, context);
	equal(summary.revision.head, context.revision);
	equal(summary.revision.dirty, false);
	equal(summary.revision.changes, null);
	ok(!summary.revision.hidden && !summary.revision.submodules);
	ok(Array.isArray(summary.passes));
	equal(summary.passes.length, plan.length);
	const maps: LineMap[] = [];
	const reports = [];
	for (const [index, pass] of plan.entries()) {
		const record = summary.passes[index];
		equal(record.name, pass.name);
		equal(record.status, "passed");
		equal(record.exitCode, 0);
		equal(record.changed, false);
		ok(!record.errors && !record.diagnostics && record.summary.passed > 0 && record.summary.failed === 0);
		const folder = join(directory, pass.name);
		const junit = await checked(join(folder, "junit.xml"), record.junit);
		const files = validateJUnit(junit, root, [...pass.files], record.summary, pass.files.length, context.revision);
		deepStrictEqual(files.sort(), record.files);
		const raw = await checked(join(folder, "lcov.info"), record.lcov);
		const lines: LineMap = new Map();
		const native = coverageReport(raw, root, lines);
		deepStrictEqual(native.excluded, record.excluded);
		ok(native.excluded.every((p) => outsideCheckout(root, p)));
		maps.push(lines);
		reports.push({ scope: pass.name, raw, executionDigest: sha256(junit) });
	}
	const { merged, incompatible } = compatibleLines(maps);
	const report = coverageInventory(inventory, merged);
	deepStrictEqual(incompatible, summary.incompatible);
	deepStrictEqual(report.sources, summary.sources);
	deepStrictEqual(report.totals, summary.totals);
	ok(report.lcov);
	equal(await checked(join(directory, "lcov.info"), summary.lcov), report.lcov);
	return { reports, summary };
}

async function stepSummary(lines: string[]) {
	if (process.env.GITHUB_STEP_SUMMARY) await appendFile(process.env.GITHUB_STEP_SUMMARY, lines.join("\n") + "\n");
}
export async function validateCampaign(sourceDirectory: string, destination: string) {
	const root = await realpath(".");
	const input = await campaignDirectory(root, sourceDirectory);
	const out = await campaignDirectory(root, destination);
	const context = ciContext();
	const plan = await testPlan("full", [
		"--parallel=2",
		"--isolate",
		"--timeout=10000",
		"--max-concurrency=2",
		"--reporter=junit",
		"--reporter-outfile=test-results.xml",
	]);
	const { files, excluded, language, roots } = sourceInventory(
		await sourcePaths(root, new AbortController().signal),
		test.languages,
		policy,
	);
	for (const f of files) {
		f.language = language.get(f.path);
		f.packageRoot = packageOf(f.path, roots);
	}
	const supported = new Map(files.filter((s) => s.supported).map((s) => [s.path, s.module]));
	const { summary, reports } = await verifyProfile(root, join(input, "full"), plan, files, context);
	const ids = selectedScanners(process.env.SCANNER_BASE);
	const campaign = {
		owner: context.repository,
		repository: context.repository,
		revision: context.revision,
		campaign: context.run,
		expected: [...plan.map((p) => p.name), "tooling", ...(ids.length ? ["scanners"] : [])],
	};
	const parts: Measurement[] = [];
	const omitted: Record<string, number> = {};
	async function add(
		scope: string,
		raw: string | { path: string; digest: string },
		packageRoot = ".",
		provider = "bun",
		version = Bun.version,
		executionDigest?: string,
	) {
		const origin = {
			...campaign,
			scope,
			provider,
			version,
			format: "lcov" as const,
			reportVersion: readers.lcov.versions[0],
			modelVersion,
			packageRoot,
			platform: context.platform,
			executionDigest,
			digest: typeof raw === "string" ? sha256(raw) : raw.digest,
		};
		const units = [];
		const native = typeof raw === "string" ? readCoverage("lcov", raw) : streamLcov(raw.path, raw.digest);
		for await (const file of native) {
			const packageDir = resolve(root, packageRoot);
			if (scope === "scanners" && outsideCheckout(packageDir, file.path)) {
				omitted[scope] = (omitted[scope] ?? 0) + 1;
				continue;
			}
			const local = source(packageDir, file.path);
			const path = local && packageRoot !== "." ? packageRoot + "/" + local : local;
			if (
				scope === "scanners" &&
				path &&
				(!path.startsWith(packageRoot + "/") || /(^|\/)(dist|node_modules|target|tmp)\//.test(path))
			) {
				omitted[scope] = (omitted[scope] ?? 0) + 1;
				continue;
			}
			const module = path && supported.get(path);
			// Assign V8 sole ownership of tooling and avoid reattributing parent
			// libraries loaded through the scanner package. Never guess dist mappings.
			if (
				!path ||
				!module ||
				(scope === "tooling"
					? module !== "tooling"
					: scope === "scanners"
						? module !== "scanners"
						: module === "tooling")
			) {
				if (
					!path &&
					!outsideCheckout(root, resolve(root, packageRoot, file.path)) &&
					!/(^|[\\/])(dist|node_modules|target|tmp)([\\/]|$)/.test(file.path)
				)
					throw new Error("Unresolved coverage identity.");
				omitted[scope] = (omitted[scope] ?? 0) + 1;
				continue;
			}
			const code = await artifact(join(root, path), 16 * 1024 * 1024);
			validateLocations(file, code);
			units.push({ ...file, path, content: sha256(code) });
		}
		parts.push({ origin, files: units });
	}
	for (const r of reports) await add(r.scope, r.raw, ".", "bun", Bun.version, r.executionDigest);
	const tools = join(input, "tooling");
	const node = JSON.parse(await artifact(join(tools, "manifest.json")));
	deepStrictEqual(node.before, context);
	deepStrictEqual(node.after, context);
	deepStrictEqual(node.selection, toolingSelection());
	equal(node.exitCode, 0);
	validateToolingEvents(await checked(join(tools, "suites.jsonl"), node.events), node.selection.files);
	equal(node.version, execFileSync("node", ["--version"], { encoding: "utf8" }).trim());
	await add("tooling", await checked(join(tools, "lcov.info"), node.digest), ".", "node-v8", node.version);
	if (ids.length) {
		const scanners = join(input, "scanners");
		const m = JSON.parse(await artifact(join(scanners, "manifest.json")));
		const selection = scannerTestPlan(ids, "linux-x64", true);
		const receipt = JSON.parse(await artifact(join(scanners, "execution.json")));
		deepStrictEqual(receipt, {
			context,
			completedPasses: selection.map(({ files, args }) => ({
				files,
				args,
				coverage: args.includes("-t") ? "uninstrumented" : "bun",
			})),
		});
		equal(m.schemaVersion, 1);
		equal(m.verified, false);
		deepStrictEqual(m.context, context);
		deepStrictEqual(m.finalContext, context);
		deepStrictEqual(m.ids, ids);
		deepStrictEqual(m.selection, selection);
		equal(m.completeSelection, ids.length === pin.scanners.length);
		deepStrictEqual(m.files, selection[0]?.files);
		deepStrictEqual(m.args, selection[0]?.args);
		equal(m.bun, Bun.version);
		equal(m.completed, true);
		equal(m.revision.head, context.revision);
		equal(m.after.head, context.revision);
		equal(m.revision.changes, m.after.changes);
		equal(m.revision.dirty, m.after.dirty);
		for (const state of [m.revision, m.after]) {
			ok(!state.hidden && !state.submodules);
			ok(state.dirty === false ? state.changes === null : state.dirty === true && /^[a-f0-9]{64}$/.test(state.changes));
		}
		equal(m.cwd, "engines/groma/plugins");
		equal(m.packageRoot, m.cwd);
		equal(m.sourceMapping, "checkout-relative");
		successfulJUnit(
			await checked(join(scanners, "junit.xml"), m.junit),
			join(root, m.cwd),
			m.files.map((f: string) => resolve(root, f)),
			context.revision,
		);
		await add("scanners", { path: join(scanners, "lcov.info"), digest: m.lcov }, m.cwd);
	}
	const result = aggregateCoverage(campaign, files, parts);
	if (result.status !== "complete")
		throw new Error(result.status === "partial" ? "Partial coverage campaign." : "Invalid coverage campaign.");
	ok(result.lcov && result.lineExport === "binary-lines-only", "Native CI requires executable line identities.");
	deepStrictEqual(result.incompatible, []);
	deepStrictEqual(result.missing, []);
	deepStrictEqual(
		result.provenance.map((p) => p.scope),
		campaign.expected,
	);
	const { lines, covered, measured, uncovered, unmeasured, unsupported } = result.totals;
	for (const count of [covered, lines, measured, uncovered, unmeasured, unsupported])
		ok(Number.isSafeInteger(count) && count >= 0);
	ok(lines > 0 && covered <= lines);
	deepStrictEqual(ciContext(), context);
	const { lcov, units, ...compact } = result;
	await mkdir(out);
	const scannerSelection = ids.length === pin.scanners.length ? "full" : ids.length ? "affected" : "skipped";
	const limitations = [
		"Native workers and compiled children have no verified unit report.",
		"Name-filtered scanner passes record execution only.",
	];
	const manifest = {
		...summary,
		...compact,
		excluded,
		omitted,
		limitations,
		lcov: sha256(lcov),
		scannerSelection,
		ids,
	};
	for (const [file, content] of [
		["lcov.info", lcov],
		["units.json", JSON.stringify(units)],
		["summary.json", JSON.stringify(manifest)],
	] as const) {
		const path = join(out, file);
		await writeFile(path, content, { flag: "wx" });
		await checked(path, sha256(content));
	}
	await stepSummary([
		"### Validated native line coverage",
		"",
		"Complete campaign for `" + context.revision + "`. Scanner qualification **" + scannerSelection + "**.",
		covered + "/" + lines + " reported lines covered (" + ((100 * covered) / lines).toFixed(2) + "%).",
		...limitations,
		"Files with hits " +
			measured +
			", zero hits " +
			uncovered +
			", unmeasured " +
			unmeasured +
			", unsupported " +
			unsupported +
			".",
		"",
		"| Module | Covered / reported lines | Measured files | Zero hits | Unmeasured | Unsupported |",
		"| --- | ---: | ---: | ---: | ---: | ---: |",
		...Object.entries(result.modules).map(([name, m]) =>
			[
				"",
				name.replace(/[^a-zA-Z0-9_-]/g, "_"),
				m.covered + "/" + m.lines,
				m.measured,
				m.zeroHit,
				m.unmeasured,
				m.unsupported,
				"",
			]
				.join(" | ")
				.trim(),
		),
		"",
		"Download `coverage-verified-" + context.revision + "` for the summary, normalized units and LCOV.",
	]);
	console.log(JSON.stringify({ campaign, modules: result.modules, omitted }));
}
if (import.meta.main) {
	const [input, out] = process.argv.slice(2);
	if (!input || !out) throw new Error("Expected input and output directories.");
	try {
		await validateCampaign(input, out);
	} catch (error) {
		const state = error instanceof Error && error.message === "Partial coverage campaign." ? "Partial" : "Invalid";
		await stepSummary([
			"### " + state + " native coverage",
			"",
			"No verified aggregate. Inspect the native producer artifacts and validation log.",
		]);
		throw error;
	}
}
