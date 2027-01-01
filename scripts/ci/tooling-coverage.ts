import { deepStrictEqual, ok } from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdir, realpath, writeFile } from "node:fs/promises";
import { join } from "node:path";
import manifest from "../../package.json";
import { readCoverage } from "../../src/features/code-quality/domain/coverage-readers.ts";
import { artifact, sha256 } from "../../src/features/code-quality/services/artifact.ts";
import { campaignDirectory, ciContext } from "./coverage-context.ts";

export function toolingSelection() {
	const glob = /^node --test "([^"]+)"$/.exec(manifest.scripts["test:tooling"])?.[1];
	if (!glob) throw new Error("Expected native tooling test selection.");
	const files = [...new Bun.Glob(glob).scanSync()].map((f) => f.replaceAll("\\", "/")).sort();
	ok(files.length);
	return { glob, files };
}
export function validateToolingEvents(text: string, expected: string[]) {
	const seen: string[] = [];
	let passed = 0;
	for (const line of text.trim().split("\n")) {
		const { file, success, counts } = JSON.parse(line);
		ok(success === true && counts.failed === 0 && counts.cancelled === 0);
		for (const k of ["tests", "passed", "skipped", "todo"]) ok(Number.isSafeInteger(counts[k]) && counts[k] >= 0);
		ok(counts.tests === counts.passed + counts.skipped + counts.todo);
		passed += counts.passed;
		seen.push(file);
	}
	deepStrictEqual(seen.sort(), expected);
	ok(passed > 0);
}
if (import.meta.main) {
	const root = await realpath(".");
	const directory = await campaignDirectory(root, process.argv[2] ?? ".");
	const before = ciContext();
	const selection = toolingSelection();
	await mkdir(directory);
	const file = join(directory, "lcov.info");
	const version = execFileSync("node", ["--version"], { encoding: "utf8" }).trim();
	// Node owns discovery, exit status, and V8 conversion. Do not run the suites twice.
	const env = { ...process.env };
	// Do not mix the test runner's private V8 output with an inherited collection.
	delete env.NODE_V8_COVERAGE;
	const child = Bun.spawn(
		[
			"node",
			"--experimental-test-coverage",

			"--test-reporter=./scripts/ci/tooling-reporter.mjs",
			"--test-reporter-destination=" + join(directory, "suites.jsonl"),
			"--test-reporter=lcov",
			"--test-reporter-destination=" + file,
			"--test",
			selection.glob,
		],
		{ stdout: "inherit", stderr: "inherit", env },
	);
	const exitCode = await child.exited;
	if (exitCode) process.exit(exitCode);
	const text = await artifact(file);
	readCoverage("lcov", text);
	const events = await artifact(join(directory, "suites.jsonl"));
	validateToolingEvents(events, selection.files);
	const after = ciContext();
	deepStrictEqual(after, before);
	await writeFile(
		join(directory, "manifest.json"),
		JSON.stringify({ before, after, selection, exitCode, version, events: sha256(events), digest: sha256(text) }),
		{ flag: "wx" },
	);
}
