import { expect, it } from "bun:test";
import { aggregateCoverage, type Campaign, type Origin } from "../../src/features/code-quality/domain/campaign.ts";
import { coverageReport } from "../../src/features/code-quality/domain/coverage.ts";
import { readCoverage } from "../../src/features/code-quality/domain/coverage-readers.ts";
import { productionFiles } from "../../src/features/code-quality/domain/inventory.ts";
import { evaluate, sourceKey, validateProfiles } from "../../src/features/code-quality/domain/policy.ts";

const native =
	"TN:\r\nSF:scripts\\release\\product-version.cjs\r\nFN:6,productVersion\nFNDA:0,productVersion\nFNF:1\nFNH:0\nBRDA:1,0,0,1\nBRDA:20,1,0,0\nBRF:2\nBRH:1\nDA:1,1\nDA:2,0\nLH:1\nLF:2\nend_of_record\n";
it("preserves Node/V8 identities, LCOV checksums and unknown branch counts", () => {
	const [file] = readCoverage("lcov", native.replace("DA:1,1", "DA:1,3,abc==").replace("1,0,0\nBRF", "1,0,-\nBRF"));
	expect(file?.lines.get(1)).toBe(3);
	expect(file?.branches?.get("20,1,0")).toBeNull();
	expect(file?.functions?.get("6,,productVersion")).toBe(0);
	for (const report of [
		native + native,
		native.replace("BRH:1", "BRH:2"),
		native.replace("FNH:0", "FNH:1"),
		native.replace("FNDA:0", "FNDA:-1"),
		native.replace("DA:1,1", "DA:1,9007199254740992"),
		native.replace("DA:2,0", "DA:1,0"),
		native.replace("FN:6", "FN:0"),
		native.slice(0, -4),
	])
		expect(() => readCoverage("lcov", report)).toThrow();
});
const xml =
	'<coverage lines-valid="2" lines-covered="1"><sources><source>/root</source></sources><packages><package name="p"><classes><class filename="a.py"><methods/><lines><line number="1" hits="3"/><line number="2" hits="0"/></lines></class></classes></package></packages></coverage>';
it("validates Cobertura totals and rejects ambiguous, unsafe or unsupported reports", () => {
	const [file] = readCoverage("cobertura", xml);
	expect(file?.path).toBe("/root/a.py");
	expect(file?.lines.get(1)).toBe(3);
	for (const report of [
		xml.slice(0, -5),
		xml.replace('number="2"', 'number="1"'),
		xml.replace('hits="3"', 'hits="0"'),
		xml.replace('hits="0"', 'hits="0" branch="true"'),
		xml.replace("</sources>", "<source>/two</source></sources>"),
		'<!DOCTYPE doc SYSTEM "file:///private">' + xml,
	])
		expect(() => readCoverage("cobertura", report)).toThrow();
});
const campaign: Campaign = {
	revision: "a".repeat(40),
	repository: "r",
	owner: "o",
	campaign: "build",
	expected: ["one", "two"],
};
function part(scope: string, raw: string) {
	const origin: Origin = {
		...campaign,
		provider: "native",
		platform: "host",
		version: "1",
		format: "lcov",
		packageRoot: ".",
		scope,
		digest: (scope === "one" ? "a" : "b").repeat(64),
	};
	return {
		origin,
		files: readCoverage("lcov", raw).map((file) => ({ ...file, path: "src/entry.js", content: "a".repeat(64) })),
	};
}
const inventory = productionFiles(["src/entry.js", "src/pending.js", "src/native.rs"], ["javascript"]);
const one = part("one", native);
const two = part("two", native.replace("DA:2,0", "DA:2,8").replace("LH:1", "LH:2"));
it("merges compatible units once and retains separate measurement counts", () => {
	const r = aggregateCoverage(campaign, inventory, [one, two]);
	expect(r).toMatchObject({
		status: "complete",
		eligible: 2,
		measured: 1,
		totals: { covered: 2, lines: 2, unsupported: 1, unmeasured: 1 },
	});
	expect(r.units[0]).toMatchObject({
		lines: [
			[1, 1],
			[2, 8],
		],
		branchTotals: { found: 2, hit: 1 },
		functionTotals: { found: 1, hit: 0 },
	});
	expect(aggregateCoverage(campaign, inventory, [one]).status).toBe("partial");
	for (const change of [
		{ owner: "other" },
		{ campaign: "another" },
		{ revision: "b".repeat(40) },
		{ repository: "other" },
		{ digest: one.origin.digest },
	])
		expect(() =>
			aggregateCoverage(campaign, inventory, [one, { ...two, origin: { ...two.origin, ...change } }]),
		).toThrow();
	for (const other of [
		part("two", native.replace("DA:2", "DA:3")),
		part("two", native.replace("20,1", "21,1")),
		{ ...two, origin: { ...two.origin, platform: "elsewhere" } },
	]) {
		const result = aggregateCoverage(campaign, inventory, [one, other]);
		expect(result.incompatible).toEqual(["src/entry.js"]);
		expect(result.lcov).toBeUndefined();
	}
});
it("gates missing sources, stale patches and incomplete measurement independently of measured lines", () => {
	const rules = {
		minCoverage: 50,
		maxUnmeasured: 0,
		minMeasurement: 70,
		requiredSources: ["entry.js"],
		requiredScopes: ["core"],
		moduleCoverage: { lib: 50 },
		completeReports: true,
		minPatchCoverage: 60,
	};
	validateProfiles({ policies: { checks: rules } });
	expect(() => validateProfiles({ policies: { checks: { minMeasurement: 101 } } })).toThrow();
	const step = { id: "one", coverage: true, capabilities: ["test"] as ["test"] };
	const observation = {
		status: "passed",
		verified: true,
		summary: { passed: 2, failed: 0 },
		lines: 2,
		covered: 1,
		reference: "key",
		coverage: {
			schemaVersion: 1 as const,
			complete: true,
			basis: "hash",
			eligible: 2,
			unmeasured: 0,
			unsupported: 1,
			zeroHit: 0,
			scopes: ["core"],
			sources: [sourceKey("entry.js")],
			modules: { lib: { lines: 2, covered: 1, eligible: 1, measured: 1, unmeasured: 0, unsupported: 0, zeroHit: 0 } },
			patch: { base: "base", candidate: "head", added: 1, removed: 1, unresolved: 0, lines: 1, covered: 1 },
		},
	};
	const baseline = { ...observation, coverageRevision: "base" };
	expect(evaluate(step, observation, rules, baseline).passed).toBe(true);
	expect(evaluate(step, observation, rules).passed).toBe(false);
	expect(evaluate(step, observation, { ...rules, informational: ["minPatchCoverage"] }).passed).toBe(true);
	for (const change of [{ scopes: [] }, { sources: [] }, { complete: false }, { modules: {} }, { unmeasured: 1 }])
		expect(
			evaluate(step, { ...observation, coverage: { ...observation.coverage, ...change } }, rules, baseline).passed,
		).toBe(false);
});

it("never promotes a reported but empty execution or nonexistent locations", () => {
	const empty = part("two", "SF:other.js\nLF:0\nLH:0\nend_of_record\n");
	empty.files = empty.files.map((f) => ({ ...f, path: "src/pending.js" }));
	expect(aggregateCoverage(campaign, inventory, [one, empty])).toMatchObject({ status: "partial", missing: ["two"] });
	expect(() => coverageReport("SF:package.json\nDA:99999,1\nLF:1\nLH:1\nend_of_record\n")).toThrow();
	expect(() => readCoverage("lcov", " ".repeat(64 * 1024 * 1024 + 1))).toThrow(/oversized/);
});
