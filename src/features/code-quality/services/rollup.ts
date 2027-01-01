import { Core } from "../../../app/devkit.ts";
import { scopes } from "../../workspaces/services/scopes.ts";
import { canonicalPath } from "../domain/source-path.ts";
import { importCoverage } from "./import-coverage.ts";
import { projectContext } from "./project.ts";
import { revision } from "./scope.ts";

// Scope selection comes only from DevKit. Each child manifest lives under
// that repository's own source root and must pass the ordinary import path.
export async function coverageRollup(root: string, manifest: string, details = false) {
	canonicalPath(manifest);
	const snapshot = async () =>
		(await scopes(root)).map(({ id, kind, path, revision, error, sourceUnavailable, isSuperproject }) => ({
			id,
			kind,
			path,
			revision,
			unavailable: Boolean(error || sourceUnavailable),
			isSuperproject,
		}));
	const before = await snapshot();
	const repositories = before.filter((s) => s.kind === "repository" || (!s.isSuperproject && s.kind === "project"));
	if (repositories.length > 64) throw new Error("Too many repositories. Select a smaller scope.");
	const seen = new Set<string>();
	const partitions = [];
	const missing: string[] = [];
	const checks = [];
	let lines = 0;
	let covered = 0;
	let eligible = 0;
	let measured = 0;
	let bytes = 0;
	for (const item of repositories.sort((a, b) => (a.id < b.id ? -1 : 1))) {
		if (item.unavailable) {
			missing.push(item.id);
			continue;
		}
		const core = new Core(item.path);
		const result = await importCoverage(core, manifest);
		if (!("status" in result)) throw new Error("Missing coverage manifest.");
		const { campaign, totals } = result;
		if (seen.has(campaign.repository)) throw new Error("Duplicate coverage repository.");
		seen.add(campaign.repository);
		checks.push({ core, campaign });
		lines += totals.lines;
		covered += totals.covered;
		eligible += result.eligible;
		measured += result.measured;
		const partition = {
			scope: item.id,
			scopeRevision: item.revision,
			campaign,
			status: result.status,
			totals,
			metrics: result.metrics,
			completeness: result.completeness,
			missing: result.missing,
			conflicts: result.conflicts,
			provenance: result.provenance,
			details: details
				? {
						identity: result.identity,
						sources: result.sources,
						units: result.units,
						excluded: result.excluded,
						rejected: result.rejected,
					}
				: undefined,
		};
		bytes += Buffer.byteLength(JSON.stringify(partition));
		if (bytes > 64 * 1024 * 1024) throw new Error("Rollup too large. Select a smaller scope.");
		partitions.push(partition);
	}
	for (const { core, campaign } of checks) {
		const project = await projectContext(core);
		const state = await revision(project.root);
		if (
			project.project !== campaign.owner ||
			state?.head !== campaign.revision ||
			state.dirty ||
			state.hidden ||
			state.submodules
		)
			throw new Error("Coverage owner or revision changed.");
	}
	if (JSON.stringify(before) !== JSON.stringify(await snapshot())) throw new Error("Coverage membership changed.");
	const complete = partitions.length > 0 && !missing.length && partitions.every((p) => p.status === "complete");
	return {
		schemaVersion: 1,
		status: complete ? "complete" : "partial",
		reusable: false,
		missing,
		partitions,
		totals: { lines, covered, eligible, measured },
	};
}
