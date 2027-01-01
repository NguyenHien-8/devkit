import { createHash } from "node:crypto";
import { lstat, readdir } from "node:fs/promises";
import { join, relative } from "node:path";
import { externalWorkspace, scanSource, scopeWorkspace, sourceBinding } from "../../../../shared/external-storage.ts";
import type { Core } from "../../../app/devkit.ts";
import {
	checkoutRevision,
	ignoredDigest,
	ignoredInventory,
	inspectEvidence,
	qualitySource,
	revisionOutsideTask,
	runManaged,
	runProfile,
	runQuality,
} from "../../code-quality/services/application.ts";
import { bindQuality, qualitySummary, selectedQuality } from "../../planning/services/quality.ts";
import { taskRevision } from "../../tasks/domain/task-fields.ts";
import { taskRequirements } from "../../tasks/services/verification.ts";
import type { Task } from "../../tasks/types/tasks.ts";
import { scopes } from "../../workspaces/services/scopes.ts";
import { brief, hash, label, type Measurement, referencePath, type State } from "../domain/checkpoint.ts";

export async function gitState(source: string | null, signal?: AbortSignal): Promise<State["git"]> {
	if (!source) return null;
	const git = await checkoutRevision(source, signal);
	return git && { ...git, branch: git.branch === null ? null : brief(git.branch) };
}

// A checkpoint never grants access to another checkout. The caller must name
// the exact related owners again before their Git state can be inspected.
export async function relatedState(core: Core, keys: string[], signal?: AbortSignal) {
	if (!keys.length) return [];
	if (keys.length > 12) throw new Error("Too many related repositories.");
	const data = core.fs.rootDir;
	const workspace = sourceBinding(data)?.workspace ?? scopeWorkspace(data) ?? data;
	if (!externalWorkspace(workspace)) throw new Error("Select registered external repositories.");
	const choices = await scopes(workspace);
	const result = [];
	for (const key of keys) {
		const repo = choices.find((entry) => entry.id === key);
		if (repo?.kind !== "repository" || repo.error || repo.sourceUnavailable || repo.path === data)
			throw new Error("Choose a different active repository key.");
		const git = await gitState(scanSource(repo.path), signal);
		if (!git?.head) throw new Error("A related repository needs a committed revision.");
		result.push({ key, revision: repo.revision, head: git.head, fingerprint: hash(git) });
	}
	return result;
}

export async function references(core: Core, paths: string[]) {
	const result = [];
	for (const path of paths) {
		const { filePath } = await core.fs.resolveProjectFile(referencePath(path));
		if (
			relative(scanSource(core.fs.rootDir), filePath).replaceAll("\\", "/") !== path ||
			(await lstat(filePath)).nlink !== 1
		)
			throw new Error("Use direct project inputs only.");
		const digest = createHash("sha256");
		for await (const part of Bun.file(filePath).stream()) digest.update(part);
		result.push({ path, digest: digest.digest("hex") });
	}
	return result;
}

function taskBasis(task: Task) {
	return { task: hash(taskRevision(task)), scope: hash(taskRequirements(task)) };
}
async function sourceBasis(root: string, task: Task, git: State["git"], signal?: AbortSignal) {
	if (!git?.dirty || !task.filePath) return hash(git);
	const rest = await revisionOutsideTask(root, task.filePath, signal);
	return hash(rest && { ...rest, branch: git.branch });
}

// Git may collapse a newly ignored directory into one entry. Only acknowledge
// that entry when the declared artifact is its sole descendant.
export async function reconcileBuildOutput(
	core: Core,
	task: Task,
	result: Measurement,
	before: State["git"],
	after: State["git"],
	signal: AbortSignal,
) {
	const path = result.artifact;
	if (
		!path ||
		!result.basis ||
		!before ||
		!after ||
		result.status !== "passed" ||
		hash({ ...after, ignored: before.ignored }) !== hash(before)
	)
		return false;
	const { root } = await qualitySource(core);
	const inventory = await ignoredInventory(root, signal);
	if (ignoredDigest(inventory) !== after.ignored || inventory.includes("\ufffd")) return false;
	const entries = inventory.split("\0");
	const entry = entries.find((item) => item === path || (item.endsWith("/") && path.startsWith(item)));
	if (!entry || ignoredDigest(entries.filter((item) => item !== entry).join("\0")) !== before.ignored) return false;
	if ((await references(core, [path]))[0]?.digest !== result.artifactDigest) return false;
	if (entry !== path) {
		let folder = join(root, entry);
		for (const part of path.slice(entry.length).split("/")) {
			const children = await readdir(folder);
			if (children.length !== 1 || children[0] !== part) return false;
			folder = join(folder, part);
		}
	}
	result.basis = { ...result.basis, git: hash(after), source: await sourceBasis(root, task, after, signal) };
	return true;
}

async function matches(core: Core, m: Measurement, git: State["git"], signal?: AbortSignal) {
	if (m.check === "quality") return false;
	if (!m.inputs || !m.project || !m.limitations || Boolean(m.profile) !== Boolean(m.selection)) return false;
	if (m.check === "test" && !m.profile && !m.files?.length) return false;
	if (m.file) await references(core, [m.file]);
	const after = await inspectEvidence(core, { ...m, check: m.check }, signal);
	if (after.project !== m.project || after.fingerprint !== m.inputs) return false;
	if (m.files?.length && hash(await references(core, m.files)) !== m.fileDigest) return false;
	if (m.artifact && (await references(core, [m.artifact]))[0]?.digest !== m.artifactDigest) return false;
	const limitations = [...after.limitations];
	if (m.check !== "build") {
		if (git?.submodules) limitations.push("unverified-submodules");
		if (git?.ignored) limitations.push("ignored-paths");
	}
	return hash(limitations) === hash(m.limitations);
}

export async function measure(
	core: Core,
	m: Measurement,
	timeoutMs: number,
	signal: AbortSignal,
	task: Task,
	git: State["git"],
	previousProfile?: Measurement,
	session?: object,
	pins?: string,
): Promise<Measurement> {
	const started = Date.now();
	const abort = AbortSignal.any([signal, AbortSignal.timeout(timeoutMs)]);
	try {
		abort.throwIfAborted();
		const { root } = await qualitySource(core);
		const basis = { ...taskBasis(task), git: hash(git), source: await sourceBasis(root, task, git, abort) };
		if (m.check === "quality") {
			const profile = selectedQuality(task);
			if (!profile) throw new Error("Select a Task quality profile.");
			const report = await runProfile(core, profile, {
				task: { ...(await bindQuality(core, task)), pins },
				allowExecution: true,
				signal: abort,
				session,
			});
			const summary = qualitySummary(report);
			return {
				...m,
				basis,
				inputs: summary.evaluation,
				portable: summary.portable,
				verified: report.verdict === "passed",
				status: report.verdict === "passed" ? "passed" : "failed",
				durationMs: Date.now() - started,
			};
		}
		let measured: Measurement;
		if (previousProfile) {
			// Read-only resume never executes a project script. A new live session may
			// explicitly revalidate the exact portable selection under the run lock.
			const observed = await runManaged(core, { ...previousProfile, check: "test" }, abort, { allowExecution: true });
			if (
				!observed ||
				observed.limitations.length ||
				observed.fingerprint !== previousProfile.inputs ||
				hash(observed.selection) !== hash(previousProfile.selection)
			)
				return { ...m, status: "stale" };
			measured = { ...previousProfile };
		} else if (m.check === "build") {
			const before = await runManaged(core, { ...m, check: m.check }, abort, { allowExecution: true });
			if (!before) return { ...m, status: "failed", durationMs: Date.now() - started };

			const artifactDigest = m.artifact ? (await references(core, [m.artifact]))[0]?.digest : undefined;
			measured = {
				...m,
				artifactDigest,
				basis,
				project: before.project,
				inputs: before.fingerprint,
				limitations: before.limitations,
				status: "passed",
				durationMs: Date.now() - started,
			};
		} else {
			const q = await runQuality(
				core,
				{ check: m.check, file: m.file, profile: m.profile, allowExecution: true, timeoutMs },
				abort,
			);
			// Validate before importing any tool-controlled metadata into private storage.
			const selection = q.scope.selection;
			for (const exe of selection?.executables ?? []) referencePath(exe.path);
			for (const pass of selection?.passes ?? []) {
				label(pass.name);
				for (const file of pass.files) referencePath(file);
			}
			const files = q.scope.files?.map(referencePath);
			measured = {
				...m,
				basis,
				project: q.scope.project,
				selection,
				files,
				fileDigest: files?.length ? hash(await references(core, files)) : undefined,
				inputs: q.evidence.inputs,
				limitations: q.evidence.limitations,
				status: q.status,
				verified: q.evidence.verified,
				reason: q.evidence.reason,
				portable: q.evidence.reusable && !m.profile,
				reusableSelection: m.profile && q.evidence.reusable ? true : undefined,
				version: q.status === "passed" ? (q.version ?? undefined) : undefined,
				durationMs: q.durationMs,
			};
			if (q.status === "passed" && hash(q.revision && { ...q.revision, branch: git?.branch }) !== basis.git)
				return { ...measured, status: "stale", verified: false, portable: false };
		}
		if (abort.aborted) return { ...m, status: "cancelled" };
		if (measured.status === "passed" && !(await matches(core, measured, git, abort)))
			return { ...measured, status: "stale", verified: false, portable: false };
		return measured;
	} catch {
		return { ...m, status: abort.aborted ? "cancelled" : "error" };
	}
}

// A passed process can still need review. Never rediscover a profile by executing a project script here.
export async function assess(
	core: Core,
	state: State,
	git: State["git"],
	task: Task,
	related?: string[],
	signal?: AbortSignal,
	quality?: { evaluation?: string; verdict: string; portable: boolean },
) {
	const drift: string[] = [];
	if (hash(state.git) !== hash(git)) drift.push("git");
	try {
		if (
			hash(
				await references(
					core,
					state.references.map((item) => item.path),
				),
			) !== hash(state.references)
		)
			drift.push("references");
	} catch {
		drift.push("references");
	}
	if (state.related?.length) {
		if (hash(state.related.map((item) => item.key)) !== hash(related ?? [])) drift.push("related-authorization");
		else
			try {
				if (hash(await relatedState(core, related ?? [], signal)) !== hash(state.related)) drift.push("related");
			} catch {
				drift.push("related");
			}
	}
	const results = [];
	if (!state.checks.length) return { drift, results: [] };
	const currentTask = taskBasis(task);
	const checkout = hash(git);
	let source: string | undefined;
	for (const item of state.checks) {
		signal?.throwIfAborted();
		let current = false;
		const exact = item.basis?.git === checkout && item.basis.task === currentTask.task;
		if (
			item.status === "passed" &&
			item.check !== "quality" &&
			item.basis &&
			item.basis.scope === currentTask.scope &&
			drift.every((reason) => reason === "git")
		) {
			try {
				if (!exact) source ??= await sourceBasis(scanSource(core.fs.rootDir), task, git, signal);
				current =
					(exact || (Boolean(git?.head) && source === item.basis.source)) && (await matches(core, item, git, signal));
			} catch {
				current = false;
			}
		}
		if (item.check === "quality")
			current =
				!!quality?.evaluation &&
				quality.verdict === "passed" &&
				item.inputs === quality.evaluation &&
				drift.every((reason) => reason === "git");
		const status =
			item.status === "running"
				? "unfinished"
				: item.status !== "passed"
					? item.status
					: !current
						? "stale"
						: !item.verified && item.check !== "build"
							? "unverified"
							: (item.check === "quality" ? !quality?.portable : !exact) ||
									!git?.head ||
									git.dirty ||
									!item.portable ||
									item.profile ||
									item.check === "build" ||
									item.limitations?.length
								? "review-required"
								: "reusable";
		results.push({
			name: item.name,
			check: item.check,
			file: item.file,
			profile: item.profile,
			artifact: item.artifact,
			artifactDigest: item.artifactDigest,
			outcome: item.status,
			canRevalidateProfile:
				item.reusableSelection &&
				exact &&
				current &&
				item.verified &&
				!item.limitations?.length &&
				status === "review-required"
					? true
					: undefined,
			status,
			version: item.version,
			durationMs: item.durationMs,
			reason: item.reason,
			inputs: item.inputs,
			limitations: item.limitations,
			project: item.project,
			files: item.files,
			selection: item.selection,
		});
	}
	return { drift, results };
}
