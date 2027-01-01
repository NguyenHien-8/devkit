import { copyFile, mkdir, realpath, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import policy from "../../devkit/quality.json";
import { compatibleLines, type LineMap, outsideCheckout } from "../../src/features/code-quality/domain/coverage.ts";
import { coverageInventory, productionFiles } from "../../src/features/code-quality/domain/inventory.ts";
import { test as bunTest } from "../../src/features/code-quality/providers/javascript.ts";
import { sha256 as digest } from "../../src/features/code-quality/services/artifact.ts";
import { collectResult } from "../../src/features/code-quality/services/collect.ts";
import { revision, sourcePaths } from "../../src/features/code-quality/services/scope.ts";
import { isWithin } from "../../src/shared/path-within.ts";
import { ciContext } from "./coverage-context.ts";
import type { TestPass } from "./run-ci-tests.ts";
import { testCommand } from "./test-suites.ts";

// Run each existing CI pass once. Preserve the terminal stream even when
// validation fails, and keep each native artifact apart from the derived one.
async function measure(pass: TestPass, folder: string) {
	await mkdir(folder);
	const args = pass.args.filter((arg) => !arg.startsWith("--reporter"));
	const { files, env } = testCommand(pass);
	const child = Bun.spawn(
		[
			process.execPath,
			"test",
			...files,
			...args,
			"--reporter=junit",
			`--reporter-outfile=${join(folder, "junit.xml")}`,
			"--coverage-reporter=lcov",
			`--coverage-dir=${folder}`,
		],
		{
			stdin: "inherit",
			stdout: "inherit",
			stderr: "pipe",
			env,
		},
	);
	// Only the terminal recap is needed to reconcile JUnit. Stream full
	// diagnostics to the CI log without buffering the entire test suite.
	const decoder = new TextDecoder();
	let tail = "";
	for await (const bytes of child.stderr) {
		process.stderr.write(bytes);
		tail = (tail + decoder.decode(bytes, { stream: true })).slice(-65536);
	}
	const raw = { stdout: "", stderr: tail + decoder.decode(), exitCode: await child.exited };
	return collectResult(bunTest, raw, process.cwd(), files, folder, true, { remaining: 64 * 1024 * 1024 });
}

export async function runCoveredTests(profile: string, plan: TestPass[], directory: string) {
	const root = await realpath(process.cwd());
	const out = resolve(directory);
	const parent = await realpath(dirname(out));
	if (parent === root || isWithin(root, parent))
		throw new Error("Select a fresh coverage directory outside the checkout.");
	if (
		!plan.length ||
		new Set(plan.map((p) => p.name)).size !== plan.length ||
		plan.some((p) => !p.files.length || !/^[\w-]+$/.test(p.name))
	)
		throw new Error("Invalid coverage plan.");
	const signal = new AbortController().signal;
	const context = process.env.GITHUB_SHA && profile === "full" ? ciContext() : undefined;
	const before = await revision(root, signal);
	if (!before?.head || before.submodules)
		throw new Error("Coverage requires a versioned source checkout without submodules.");
	const inventory = productionFiles(await sourcePaths(root, signal), bunTest.languages, policy);
	await mkdir(out);
	const passes = [];
	const lines: LineMap[] = [];
	let status = 0;
	const copies = [];
	for (const pass of plan) {
		const folder = join(out, pass.name);
		const { result, tested, lines: records } = await measure(pass, folder);
		const target = pass.args.find((arg) => arg.startsWith("--reporter-outfile="))?.slice("--reporter-outfile=".length);
		if (target && result.raw.junit !== undefined) copies.push([join(folder, "junit.xml"), target] as const);
		const after = await revision(root, signal);
		const changed = JSON.stringify(after) !== JSON.stringify(before);
		const excluded = result.coverage?.excluded ?? [];
		passes.push({
			name: pass.name,
			files: tested?.sort(),
			junit: result.raw.junit && digest(result.raw.junit),
			status: result.status,
			summary: result.summary,
			exitCode: result.raw.exitCode,
			errors: result.raw.reportErrors,
			changed,
			excluded,
			lcov: result.coverage && digest(result.coverage.lcov),
		});
		if (result.status !== "passed" || changed || excluded.some((path) => !outsideCheckout(root, path))) {
			console.error("Unverified coverage pass", pass.name, result.status, result.raw.reportErrors, changed, excluded);
			status ||= result.raw.exitCode || 1;
		}
		lines.push(records);
	}
	const compatible = status ? undefined : compatibleLines(lines);
	const report = compatible && coverageInventory(inventory, compatible.merged);
	if (!report?.lcov) {
		console.error("No compatible verified line aggregate. Inspect the native reports.");
		status ||= 1;
	}
	const summary = {
		schemaVersion: 1,
		context,
		finalContext: context && ciContext(),
		profile,
		revision: before,
		bun: Bun.version,
		plan: digest(JSON.stringify(plan)),
		passes,
		incompatible: compatible?.incompatible,
		sources: report?.sources,
		totals: report?.totals,
		lcov: report?.lcov && digest(report.lcov),
	};
	await writeFile(join(out, "summary.json"), `${JSON.stringify(summary, null, 2)}\n`, { flag: "wx" });
	if (report?.lcov) await writeFile(join(out, "lcov.info"), report.lcov, { flag: "wx" });
	// Publish requested JUnit paths only after the last worktree observation.
	for (const [file, target] of copies) await copyFile(file, target);
	return status;
}
