import { relative, resolve, sep } from "node:path";
import { SaxesParser } from "saxes";
import { isWithin } from "../../../shared/path-within.ts";
import type { Sample } from "./test-results.ts";

// Bun nests describe blocks and includes TODO in the skipped count at every level.
function inspectJUnit(xml: string, root: string, selection: string[]) {
	const invalid = () => {
		throw new Error("Incomplete or inconsistent Bun JUnit report.");
	};
	function identity(path: string) {
		const file = resolve(root, path);
		if (!isWithin(root, file)) invalid();
		return relative(root, file).split(sep).join("/");
	}
	const expected = new Set(selection.map(identity));
	const seen = new Set<string>();
	const parser = new SaxesParser();
	const totals = { tests: 0, failures: 0, skipped: 0 };
	let todo = 0;
	const cases: Sample[] = [];
	let truncated = false;
	const stack: { name: string; file?: string; attrs: Record<string, string>; start: typeof totals }[] = [];
	let outcome: string | undefined;
	// Bun emits CI metadata once, before the children of a file suite.
	const metadata = new Map<string, string>();
	const properties = new Set<string>();
	let allowProperties = false;
	const metadataText = (text: string) => {
		const parent = stack.at(-1)?.name;
		if ((parent === "properties" || parent === "property") && text.trim()) invalid();
	};
	parser.on("text", metadataText);
	parser.on("cdata", metadataText);
	parser.on("doctype", invalid);
	parser.on("opentag", ({ name, attributes: attrs }) => {
		const parent = stack.at(-1);
		let file = parent?.file;
		if (!parent) {
			if (name !== "testsuites") invalid();
		} else if (name === "testsuite" && (parent.name === "testsuites" || parent.name === "testsuite")) {
			if (!attrs.file) return invalid();
			const path = identity(attrs.file);
			if (file ? file !== path : seen.has(path) || (expected.size && !expected.has(path))) invalid();
			allowProperties = !file;
			seen.add(path);
			file = path;
		} else if (name === "properties" && parent.name === "testsuite" && stack.length === 2) {
			if (!allowProperties || Object.keys(attrs).length) invalid();
			allowProperties = false;
			properties.clear();
		} else if (name === "property" && parent.name === "properties") {
			const key = attrs.name;
			if (
				(key !== "ci" && key !== "commit") ||
				!attrs.value?.trim() ||
				Object.keys(attrs).length !== 2 ||
				properties.has(key) ||
				(metadata.has(key) && metadata.get(key) !== attrs.value)
			)
				return invalid();
			metadata.set(key, attrs.value);
			properties.add(key);
		} else if (name === "testcase" && parent.name === "testsuite") {
			if (!attrs.file || identity(attrs.file) !== file || attrs.name === undefined) invalid();
			allowProperties = false;
			outcome = undefined;
			totals.tests++;
		} else if (parent.name === "testcase" && (name === "failure" || name === "skipped") && !outcome) {
			outcome = name;
			if (name === "failure") totals.failures++;
			else {
				totals.skipped++;
				if (attrs.message === "TODO") {
					todo++;
					outcome = "todo";
				}
			}
		} else invalid();
		stack.push({ name, file, attrs, start: { ...totals } });
	});
	parser.on("closetag", () => {
		const node = stack.pop();
		if (node?.name === "testcase") {
			if (cases.length < 10000)
				cases.push({
					suite: [node.file, ...stack.slice(2).map((x) => x.attrs.name)].join(" › "),
					name: node.attrs.name ?? "",
					ms: Number(node.attrs.time) * 1000,
					outcome:
						outcome === "todo"
							? "todo"
							: outcome === "failure"
								? "failed"
								: outcome === "skipped"
									? "skipped"
									: "passed",
				});
			else truncated = true;
		}
		if (node?.name === "properties" && !properties.size) invalid();
		if (node?.name === "testsuite" || node?.name === "testsuites") {
			if (totals.tests === node.start.tests && node.name === "testsuite" && stack.length === 1) invalid();
			for (const key of ["tests", "failures", "skipped"] as const)
				if (node.attrs[key] !== String(totals[key] - node.start[key])) invalid();
			if (node.attrs.errors !== undefined && node.attrs.errors !== "0") invalid();
		}
	});
	parser.write(xml).close();
	if (expected.size && expected.size !== seen.size) invalid();
	return {
		cases,
		truncated,
		files: [...seen],
		commit: metadata.get("commit"),
		summary: {
			passed: totals.tests - totals.failures - totals.skipped,
			failed: totals.failures,
			todo,
			skipped: totals.skipped - todo,
		},
	};
}
export function validateJUnit(
	xml: string,
	root: string,
	selection: string[],
	summary: Record<string, number>,
	fileCount: number,
	expectedCommit?: string,
	capture?: (cases: Sample[], truncated: boolean) => void,
) {
	const report = inspectJUnit(xml, root, selection);
	if (
		(expectedCommit && report.commit && report.commit !== expectedCommit) ||
		report.files.length !== fileCount ||
		Object.entries(report.summary).some(([k, v]) => v !== summary[k])
	)
		throw new Error("Incomplete or inconsistent Bun JUnit report.");
	capture?.(report.cases, report.truncated);
	return report.files;
}
export function successfulJUnit(xml: string, root: string, selection: string[], expectedCommit?: string) {
	const report = inspectJUnit(xml, root, selection);
	if (
		(expectedCommit && report.commit && report.commit !== expectedCommit) ||
		!report.summary.passed ||
		report.summary.failed
	)
		throw new Error("No successful test execution.");
	return { files: report.files, summary: report.summary, commit: report.commit };
}
