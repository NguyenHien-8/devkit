import { requireProjectOrSuperprojectRoot } from "../../../app/cli/project.ts";
import { Core } from "../../../app/devkit.ts";
import { coverageStore } from "../services/application.ts";

type Options = {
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
	const store = await coverageStore(new Core(await requireProjectOrSuperprojectRoot()), signal);
	const print = (result: unknown) => console.log(JSON.stringify(result, null, json ? undefined : 2));
	function only(...keys: string[]) {
		if (Object.keys(options).some((k) => !["history", "json", ...keys].includes(k)))
			throw new Error("Unexpected coverage history option.");
	}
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
