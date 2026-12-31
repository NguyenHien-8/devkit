import { createHash } from "node:crypto";
import { lstat } from "node:fs/promises";
import { relative } from "node:path";
import { externalWorkspace, scanSource, scopeWorkspace, sourceBinding } from "../../../../shared/external-storage.ts";
import { localGit, readOnlyGitEnvironment } from "../../../../shared/git.ts";
import type { Core } from "../../../app/devkit.ts";
import { execute } from "../../code-quality/services/execute.ts";
import { resolveTool, runQuality } from "../../code-quality/services/run.ts";
import { inputs, qualitySource, revision } from "../../code-quality/services/scope.ts";
import { scopes } from "../../workspaces/services/scopes.ts";
import { brief, hash, type Measurement, referencePath, type State } from "../domain/checkpoint.ts";

export async function gitState(source: string | null): Promise<State["git"]> {
	if (!source) return null;
	const git = await revision(source);
	if (!git) return null;
	const ref = await execute(
		source,
		[localGit(), "symbolic-ref", "--quiet", "--short", "HEAD"],
		AbortSignal.timeout(10000),
		readOnlyGitEnvironment,
	);
	if (ref.incomplete || ![0, 1].includes(ref.exitCode)) throw new Error("Cannot verify Git branch.");
	return { ...git, branch: ref.exitCode ? null : brief(ref.stdout.trim()) };
}

// A checkpoint never grants access to another checkout. The caller must name
// the exact related owners again before their Git state can be inspected.
export async function relatedState(core: Core, keys: string[]) {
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
		const git = await gitState(scanSource(repo.path));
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

async function inspect(core: Core, m: Measurement) {
	const { root, project } = await qualitySource(core);
	if (m.check === "build") {
		const manifest = JSON.parse(await core.fs.readProjectFileText("package.json"));
		if (typeof manifest.scripts?.build !== "string" || !manifest.scripts.build.trim())
			throw new Error("No build script.");
	}
	const check = m.check === "build" ? "test" : m.check;
	const tool = await resolveTool(core, root, { check, file: m.file, profile: m.profile });
	if (!tool) throw new Error("Tool unavailable.");
	if (m.file) await references(core, [m.file]);
	const observed = await inputs(core, root, tool.bin, m.file, undefined, check);
	return { root, tool, fingerprint: hash([project, tool.args, observed]) };
}

export async function measure(
	core: Core,
	m: Measurement,
	timeoutMs: number,
	signal: AbortSignal,
): Promise<Measurement> {
	const started = Date.now();
	const abort = AbortSignal.any([signal, AbortSignal.timeout(timeoutMs)]);
	try {
		abort.throwIfAborted();
		const before = await inspect(core, m);
		let measured: Measurement;
		if (m.check === "build") {
			const output = await execute(before.root, [before.tool.bin, "--no-install", "run", "build"], abort);
			measured = {
				...m,
				status: output.exitCode || output.incomplete ? "failed" : "passed",
				durationMs: Date.now() - started,
			};
		} else {
			const q = await runQuality(
				core,
				{ check: m.check, file: m.file, profile: m.profile, allowExecution: true, timeoutMs },
				abort,
			);
			measured = {
				...m,
				status: q.status,
				verified: q.evidence.verified,
				reason: q.evidence.reason,
				portable: q.evidence.reusable && !m.profile,
				version: q.version ?? undefined,
				durationMs: q.durationMs,
			};
		}
		if (abort.aborted) return { ...m, status: "cancelled" };
		if ((await inspect(core, m)).fingerprint !== before.fingerprint) return { ...m, status: "stale" };
		return { ...measured, inputs: before.fingerprint };
	} catch {
		return { ...m, status: abort.aborted ? "cancelled" : "error" };
	}
}

// A passed process can still need review. Never rediscover a profile by executing a project script here.
export async function assess(core: Core, state: State, git: State["git"], related?: string[]) {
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
				if (hash(await relatedState(core, related ?? [])) !== hash(state.related)) drift.push("related");
			} catch {
				drift.push("related");
			}
	}
	const results = [];
	for (const item of state.checks) {
		let current = false;
		if (item.inputs && !drift.length) {
			try {
				current = item.inputs === (await inspect(core, item)).fingerprint;
			} catch {
				current = false;
			}
		}
		const status =
			item.status === "running"
				? "unfinished"
				: item.status !== "passed"
					? item.status
					: !current
						? "stale"
						: !item.verified && item.check !== "build"
							? "unverified"
							: !git?.head || !item.portable
								? "review-required"
								: "reusable";
		results.push({
			name: item.name,
			check: item.check,
			file: item.file,
			profile: item.profile,
			status,
			version: item.version,
			durationMs: item.durationMs,
			reason: item.reason,
		});
	}
	return { drift, results };
}
