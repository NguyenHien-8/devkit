import { requireProjectOrSuperprojectRoot } from "../../../app/cli/project.ts";
import { Core } from "../../../app/devkit.ts";
import { analyzeHistory, coverageStore, nativeReport } from "../services/application.ts";

type Options = {
	testHistory?: boolean;
	metric?: string;
	reportFormat?: string;
	qualityProfile?: string;
	groupBy?: string;
	path?: string;
	ownership?: boolean;
	details?: boolean;
	baseline?: string;
	baseRevision?: string;
	mergeBase?: boolean;
	history: string;
	snapshot?: string;
	campaign?: string;
	repository?: string;
	revision?: string;
	scope?: string;
	provider?: string;
	profile?: string;
	reference?: string;
	limit?: string;
	offset?: string;
	maxCount?: string;
	maxDays?: string;
	maxBytes?: string;
	apply?: boolean;
	json?: boolean;
	lcov?: boolean;
};
function number(value?: string) {
	if (value === undefined) return;
	if (!/^\d+$/.test(value) || !Number.isSafeInteger(Number(value))) throw new Error("Expected a nonnegative integer.");
	return Number(value);
}
export const historyKeys = [
	"testHistory",
	"reportFormat",
	"metric",
	"groupBy",
	"path",
	"mergeBase",
	"ownership",
	"history",
	"snapshot",
	"campaign",
	"repository",
	"revision",
	"scope",
	"limit",
	"offset",
	"maxCount",
	"maxDays",
	"maxBytes",
	"apply",
];
export async function history(options: Options, signal: AbortSignal) {
	const { history: action, snapshot: id, scope, json } = options;
	const core = new Core(await requireProjectOrSuperprojectRoot());
	const print = (result: unknown) => console.log(JSON.stringify(result, null, json ? undefined : 2));
	function only(...keys: string[]) {
		if (
			options.testHistory &&
			["list", "inspect", "pin", "unpin", "verify", "cleanup", "usage", "rebuild"].includes(action)
		)
			keys.push("testHistory");
		if (Object.keys(options).some((k) => !["history", "json", ...keys].includes(k)))
			throw new Error("Unexpected coverage history option.");
	}
	if (action === "report") {
		only(
			"qualityProfile",
			"snapshot",
			"reference",
			"baseline",
			"baseRevision",
			"mergeBase",
			"revision",
			"reportFormat",
			"details",
			"campaign",
			"scope",
			"provider",
			"profile",
			"lcov",
		);
		if ([json, options.lcov, options.reportFormat].filter(Boolean).length > 1)
			throw Error("Choose a single report format.");
		const { qualityProfile, reportFormat, lcov, limit: _limit, offset: _offset, ...query } = options;
		const report = await nativeReport(
			core,
			query,
			qualityProfile,
			reportFormat ?? (lcov ? "lcov" : json ? "json" : "markdown"),
			signal,
		);
		process.stdout.write(report.text);
		if (report.blocked) process.exitCode = 1;
		return;
	}
	if (["analyze", "compare", "patch", "trend", "gaps"].includes(action)) {
		only(
			"metric",
			"groupBy",
			"path",
			"mergeBase",
			"ownership",
			"snapshot",
			"baseline",
			"baseRevision",
			"reference",
			"limit",
			"offset",
			"details",
			"campaign",
			"repository",
			"revision",
			"provider",
			"profile",
			"scope",
		);
		const result = await analyzeHistory(
			core,
			{ ...options, limit: number(options.limit), offset: number(options.offset) },
			signal,
		);
		if (json) return print(result);
		console.log(action, result.metric, result.candidate.revision, result.candidate.snapshot);
		console.log(result.selection, result.reason ?? "", result.lineage ?? "");
		if (result.baseline) console.log("Baseline", result.baseline.revision, result.baseline.snapshot);
		console.log(result.summary.hit + "/" + result.summary.found, "covered", result.summary.counts);
		if (result.patch)
			console.log(
				"Patch",
				result.patch.status,
				result.patch.hit + "/" + result.patch.found,
				"unresolved",
				result.patch.unresolved,
			);
		for (const row of result.groups)
			console.log(
				JSON.stringify(row.name),
				row.state,
				row.candidate.hit + "/" + row.candidate.found,
				"lost",
				row.lost,
				"recovered",
				row.recovered,
				"removed",
				row.removed,
			);
		for (const point of result.trend)
			console.log(point.revision, point.lineage, point.state, point.hit + "/" + point.found);
		if (action === "gaps" || options.details)
			for (const f of result.findings)
				console.log(f.kind, JSON.stringify(f.path), f.line ?? "", f.reason ?? "", f.recommendation);
		if (options.ownership) print(result.context);
		if (options.details) print(result.details);
		return;
	}
	const store = await coverageStore(core, signal, options.testHistory ? "tests" : "coverage");
	switch (action) {
		case "list": {
			only("campaign", "repository", "revision", "scope", "provider", "profile", "reference", "limit", "offset");
			const { campaign, repository, revision, provider, profile, reference } = options;
			const page = await store.list({
				campaign,
				repository,
				revision,
				scope,
				provider,
				profile,
				evidence: reference,
				limit: number(options.limit),
				offset: number(options.offset),
			});
			if (json) return print(page);
			console.log(page.total, "coverage snapshots");
			for (const row of page.results)
				console.log(row.id, row.manifest.created, row.manifest.campaign, row.manifest.status, row.manifest.trust);
			return;
		}
		case "usage":
			only();
			return print(await store.usage());
		case "verify":
		case "rebuild":
			only();
			return print(await store.verify(action === "rebuild"));
		case "cleanup": {
			only("maxCount", "maxBytes", "maxDays", "apply");
			const plan = await store.cleanup(
				{ maxCount: number(options.maxCount), maxDays: number(options.maxDays), maxBytes: number(options.maxBytes) },
				options.apply,
			);
			return print(plan);
		}
	}
	if (!id) throw new Error("Use --snapshot coverage:v1:<digest>.");
	if (action === "export") {
		only("scope", "snapshot", "lcov");
		if (options.lcov && scope) throw new Error("Select either a native scope or aggregate LCOV.");
		if (scope) {
			const text = await store.exportReport(id, scope);
			if (json) return print({ id, scope, text });
			process.stdout.write(text);
			return;
		}
		const { payload } = await store.inspect(id);
		if (options.lcov) {
			const report = payload.report;
			if (json || !report?.lcov || report.lineExport !== "binary-lines-only" || report.status !== "complete")
				throw new Error("No complete aggregate LCOV.");
			process.stdout.write(report.lcov);
			return;
		}
		return print(payload);
	}
	only("snapshot");
	if (action === "inspect") return print(await store.inspect(id));
	if (action === "pin" || action === "unpin") return print(await store.setPin(id, action === "pin"));
	throw new Error("Unknown coverage history operation.");
}
