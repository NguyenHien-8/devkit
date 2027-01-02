import type { Core } from "../../../app/devkit.ts";
import type { aggregateCoverage } from "../domain/campaign.ts";
import { modelVersion } from "../domain/coverage-readers.ts";
import { inventoryVersion } from "../domain/inventory.ts";
import { pathResolver } from "../domain/source-path.ts";
import { sha256 } from "./artifact.ts";
import { coverageStore } from "./coverage-store.ts";
import { hashQuality } from "./evidence-store.ts";
import { projectContext } from "./project.ts";
import type { coverageRollup } from "./rollup.ts";
import type { QualityResult } from "./run.ts";

type Report = ReturnType<typeof aggregateCoverage>;
export const sensitive =
	/(?:-----BEGIN |\bBearer\s|(?:token|secret|password|api[_-]?key)\s*[=:]|gh[pousr]_|github_pat_|AKIA[A-Z0-9]{16}|:\/\/[^/\s]+@)/i;

// Only retain native bytes with a closed vocabulary. Arbitrary JSON/XML, free
// text, function names and source maps can include source code or credentials.
function safeReport(text: string, paths: Set<string>) {
	if (sensitive.test(text)) return false;
	const resolve = pathResolver();
	function knownSource(file: string) {
		try {
			return paths.has(resolve(file).path);
		} catch {
			return false;
		}
	}
	return text
		.split(/\r?\n/)
		.every(
			(line) =>
				!line ||
				line === "TN:" ||
				line === "end_of_record" ||
				/^(?:DA:\d+,\d+|(?:LF|LH|FNF|FNH|BRF|BRH):\d+|BRDA:\d+,\d+,\d+,(?:\d+|-))$/.test(line) ||
				(line.startsWith("SF:") && knownSource(line.slice(3))) ||
				/^mode: (?:set|count|atomic)$/.test(line) ||
				(/^[^:]+:\d+\.\d+,\d+\.\d+ \d+ \d+$/.test(line) && knownSource(line.split(":")[0] ?? "")),
		);
}
function privateModel(report: unknown) {
	// Keep counter identities comparable without storing producer labels or absolute paths.
	return JSON.parse(
		JSON.stringify(report, (key, value) => {
			if (typeof value === "string") {
				if (["reported", "prefix", "testName", "sourceVersion", "id", "missed", "type"].includes(key))
					return sha256(value);
				if (sensitive.test(value)) throw new Error("Sensitive coverage metadata cannot be persisted.");
			}
			if (key === "checksums" && Array.isArray(value)) return value.map(([line, checksum]) => [line, sha256(checksum)]);
			if ((key === "functions" || key === "branches") && Array.isArray(value))
				return value.map(([name, hits]) => [sha256(String(name)), hits]);
			return value;
		}),
	);
}
export async function nativeCapture(core: Core, project: string, paths: string[], signal: AbortSignal) {
	const store = await coverageStore(core, signal);
	if ((await projectContext(core)).project !== project) throw new Error("Coverage owner changed before capture.");
	const known = new Set(paths);
	return async (text: string) => {
		if (safeReport(text, known)) await store.stage(text);
	};
}
type Capture = {
	raw: Map<string, string>;
	policy: string;
	inputs?: string;
	configuration: string;
	profile?: string;
	evidence?: string;
	native?: QualityResult;
	excluded: unknown;
	patch?: unknown;
};
export function privateCoverage(report: Report) {
	const normalized = privateModel(report);
	// Keep numeric LCOV coordinates next to redacted identities. Never infer
	// coordinates from the hashes in an earlier observation.
	for (const [i, u] of report.units.entries()) {
		const locations: Partial<Record<"branches" | "functions", [number, number | null, string][]>> = {};
		for (const metric of ["branches", "functions"] as const) {
			const values = u[metric];
			if (values?.length)
				locations[metric] = values.map(([name]) => {
					const [line, end] = name.split(",", 3);
					const start = name.indexOf(",") + 1;
					const identity = name.slice(metric === "functions" ? name.indexOf(",", start) + 1 : start);
					return [Number(line), metric === "functions" && end ? Number(end) : null, sha256(identity)];
				});
		}
		if (Object.keys(locations).length) normalized.units[i].locations = locations;
	}
	return normalized as Report;
}
export async function saveCampaign(core: Core, report: Report, capture: Capture, signal: AbortSignal) {
	const { campaign: c, provenance } = report;
	const store = await coverageStore(core, signal);
	const project = await projectContext(core);
	if (project.project !== c.owner || hashQuality(project.policy) !== capture.policy)
		throw new Error("Coverage owner or policy changed.");
	const paths = new Set(report.sources.map((f) => f.path));
	// Bun includes tracked preload helpers even though they are excluded from the denominator.
	const nativeRoot = capture.native?.scope.packageRoot;
	for (const { path } of capture.native?.inventory?.excluded ?? [])
		paths.add(nativeRoot && nativeRoot !== "." ? nativeRoot + "/" + path : path);
	const raw = new Map<string, string>();
	const reports = provenance.map(({ scope, format, digest, packageRoot }) => {
		const text = capture.raw.get(digest);
		if (text === undefined || sha256(text) !== digest) throw new Error("Missing or changed coverage report.");
		const eligible =
			(format === "lcov" || format === "go") &&
			safeReport(
				text,
				packageRoot === "."
					? paths
					: new Set(
							[...paths].filter((p) => p.startsWith(packageRoot + "/")).map((p) => p.slice(packageRoot.length + 1)),
						),
			);
		if (eligible) raw.set(digest, text);
		return { scope, format, digest, artifact: eligible ? { digest, bytes: Buffer.byteLength(text) } : undefined };
	});
	const native = capture.native;
	const trust = !native ? "imported" : native.evidence.verified ? "verified-run" : "unverified";
	const normalized = privateCoverage(report);
	return store.publish(
		{
			branch: native?.branch && !sensitive.test(native.branch) ? native.branch : undefined,
			packageRoot: native?.scope.packageRoot,
			campaign: c.campaign,
			repositories: [c.repository],
			revisions: [c.revision],
			scopes: c.expected,
			providers: [...new Set(provenance.map((p) => p.provider))],
			profile: capture.profile ?? native?.scope.profile,
			managed: capture.profile !== undefined,
			evidence: capture.evidence,
			status: report.status,
			trust,
			modelVersion,
			inventoryVersion,
			reports,
		},
		{
			report: normalized,
			excluded: privateModel(capture.excluded ?? []),
			patch: capture.patch && privateModel(capture.patch),
			inputs: capture.inputs,
			policy: capture.policy,
			measurementPolicy: hashQuality([
				project.policy.modules,
				project.policy.languages,
				project.policy.include,
				project.policy.exclude,
				project.policy.providers,
			]),
			configuration: capture.configuration,
			inventory: hashQuality(report.identity),
			mapping: hashQuality(report.units.map((u) => u.mappings)),
			verification: native
				? {
						status: native.status,
						verified: native.evidence.verified,
						reason: native.evidence.reason,
						limitations: native.evidence.limitations,
						revision: native.revision,
						execution: native.execution,
						selection: hashQuality(native.scope),
						version: native.version,
					}
				: { verified: false, limitations: ["imported"] },
			omittedReports: reports.filter((r) => !r.artifact).map((r) => r.scope),
		},
		raw,
	);
}

export async function saveNative(core: Core, result: QualityResult, signal: AbortSignal, profile?: string) {
	const campaign = result.inventory?.campaign;
	if (!campaign) throw new Error("No validated coverage observation to persist.");
	if (!result.policyDigest) throw new Error("Missing coverage policy fingerprint.");
	const raw = new Map<string, string>();
	for (const pass of result.invocations ?? [result]) {
		if (pass.raw?.report) raw.set(sha256(pass.raw.report), pass.raw.report);
		if (pass.coverage) raw.set(sha256(pass.coverage.lcov), pass.coverage.lcov);
	}
	return saveCampaign(
		core,
		campaign,
		{
			raw,
			policy: result.policyDigest,
			configuration: hashQuality([result.scope, result.execution.executable]),
			inputs: result.evidence.inputs,
			excluded: result.inventory?.excluded.map((e) => ({
				...e,
				path:
					result.scope.packageRoot && result.scope.packageRoot !== "."
						? result.scope.packageRoot + "/" + e.path
						: e.path,
			})),
			native: result,
			profile,
			evidence: result.evidence.reference,
		},
		signal,
	);
}

// A parent owns aggregate counts, never copies of a child repository's artifacts.
export async function saveRollup(
	store: Awaited<ReturnType<typeof coverageStore>>,
	result: Awaited<ReturnType<typeof coverageRollup>>,
) {
	const parts = result.partitions;
	return store.publish(
		{
			trust: "rollup",
			campaign: "rollup",
			repositories: parts.map((p) => p.campaign.repository),
			revisions: parts.map((p) => p.campaign.revision),
			scopes: [],
			providers: [...new Set(parts.flatMap((p) => p.provenance.map((o) => o.provider)))],
			status: result.status,
			modelVersion,
			inventoryVersion,
			reports: [],
		},
		{
			totals: result.totals,
			missing: result.missing.length,
			verified: false,
			partitions: parts.map((p) => ({
				repository: p.campaign.repository,
				revision: p.campaign.revision,
				campaign: p.campaign.campaign,
				totals: p.totals,
				status: p.status,
				scope: hashQuality([p.scope, p.scopeRevision]),
				provenance: hashQuality(p.provenance),
			})),
		},
		new Map(),
	);
}
