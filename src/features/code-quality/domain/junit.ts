import { relative, resolve, sep } from "node:path";
import { SaxesParser } from "saxes";
import { isWithin } from "../../../shared/path-within.ts";

// Bun nests describe blocks and includes TODO in the skipped count at every level.
export function validateJUnit(
	xml: string,
	root: string,
	selection: string[],
	summary: Record<string, number>,
	fileCount: number,
) {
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
	const stack: { name: string; file?: string; attrs: Record<string, string>; start: typeof totals }[] = [];
	let outcome: string | undefined;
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
			seen.add(path);
			file = path;
		} else if (name === "testcase" && parent.name === "testsuite") {
			if (!attrs.file || identity(attrs.file) !== file || attrs.name === undefined) invalid();
			outcome = undefined;
			totals.tests++;
		} else if (parent.name === "testcase" && (name === "failure" || name === "skipped") && !outcome) {
			outcome = name;
			if (name === "failure") totals.failures++;
			else {
				totals.skipped++;
				if (attrs.message === "TODO") todo++;
			}
		} else invalid();
		stack.push({ name, file, attrs, start: { ...totals } });
	});
	parser.on("closetag", () => {
		const node = stack.pop();
		if (node?.name === "testsuite" || node?.name === "testsuites") {
			if (totals.tests === node.start.tests && node.name === "testsuite" && stack.length === 1) invalid();
			for (const key of ["tests", "failures", "skipped"] as const)
				if (node.attrs[key] !== String(totals[key] - node.start[key])) invalid();
			if (node.attrs.errors !== undefined && node.attrs.errors !== "0") invalid();
		}
	});
	parser.write(xml).close();
	if (
		seen.size !== fileCount ||
		(expected.size && expected.size !== seen.size) ||
		totals.tests - totals.failures - totals.skipped !== summary.passed ||
		totals.failures !== summary.failed ||
		todo !== summary.todo ||
		totals.skipped - todo !== summary.skipped
	)
		invalid();
}
