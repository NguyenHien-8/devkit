import { createHash } from "node:crypto";
import type { Check } from "../../code-quality/domain/reports.ts";
import type { ProfileSelection } from "../../code-quality/services/profiles.ts";

export const hash = (value: unknown) => createHash("sha256").update(JSON.stringify(value)).digest("hex");
export const digestPattern = /^[a-f0-9]{64}$/;
export function label(value: string) {
	if (!/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}$/.test(value)) throw new Error("Invalid continuity key.");
	return brief(value);
}

export function brief(value: string) {
	if (
		typeof value !== "string" ||
		!value.trim() ||
		value.length > 800 ||
		/[\p{Cc}\p{Cf}]|(?:[a-z]:[\\/]|(?:^|[^\w.])(?:\/|\\\\))|:\/\/|-----BEGIN|(?:password|authorization|secret|api[_-]?key|token|credential)\s*[:=]|bearer\s|(?:gh[pousr]_|github_pat_|sk-|AKIA|xox[baprs]-)[\w-]{8,}|[A-Za-z0-9+_=-]{48,}/iu.test(
			value,
		)
	)
		throw new Error("Use a short public-safe summary without paths, control characters or credentials.");
	return value.trim();
}
export type Progress = {
	objective: string;
	scope: string;
	completed: string;
	pending: string;
	decisions: string;
	blockers: string;
	next: string;
};
export type Measurement = {
	name: string;
	check: Check | "build";
	file?: string;
	profile?: string;
	artifact?: string;
	artifactDigest?: string;
	reusableSelection?: boolean;
	status: string;
	verified: boolean;
	portable: boolean;
	inputs?: string;
	project?: string;
	selection?: ProfileSelection;
	files?: string[];
	fileDigest?: string;
	limitations?: string[];
	// The observed checkout and Task basis stay attached to the result across saves.
	basis?: { git: string; source: string; task: string; scope: string };
	version?: string;
	durationMs?: number;
	reason?: string;
};
export type State = {
	version: 1;
	owner: string;
	mount?: string;
	task: string;
	created: string;
	agent: string;
	parent: string | null;
	at: string;
	revision: string;
	planningDigest?: string;
	git: {
		head: string | null;
		branch: string | null;
		dirty: boolean;
		changes: string | null;
		hidden?: number;
		ignored?: string;
		submodules?: string;
	} | null;
	progress: Progress;
	required: string[];
	checks: Measurement[];
	related?: { key: string; revision: string; head: string; fingerprint: string }[];
	references: { path: string; digest: string }[];
	review?: string;
	scopeChange?: string;
	closed: boolean;
};
export function referencePath(path: string) {
	brief(path);
	if (
		!path ||
		path.length > 256 ||
		path.split("/").some((p) => !p || p === "." || p === ".." || p.toLowerCase() === ".git" || /^\.env/i.test(p)) ||
		/[\\:*?"<>|\p{Cc}]/u.test(path)
	)
		throw new Error("Use a project-relative input path.");
	return path;
}
export function validate(state: State) {
	if (
		state.version !== 1 ||
		!digestPattern.test(state.owner) ||
		(state.mount !== undefined && !digestPattern.test(state.mount)) ||
		!state.task ||
		!state.created ||
		!state.revision ||
		(state.planningDigest !== undefined &&
			(typeof state.planningDigest !== "string" || !digestPattern.test(state.planningDigest))) ||
		(state.parent !== null && !digestPattern.test(state.parent)) ||
		!Number.isFinite(Date.parse(state.at)) ||
		typeof state.closed !== "boolean"
	)
		throw new Error("Invalid checkpoint.");
	label(state.agent);
	for (const field of ["objective", "scope", "completed", "pending", "decisions", "blockers", "next"] as const)
		brief(state.progress[field]);
	if (!/^[a-f0-9]{12}$/.test(state.revision) || typeof state.created !== "string" || typeof state.task !== "string")
		throw new Error("Invalid task identity.");
	if (state.git) {
		if (state.git.branch !== null) brief(state.git.branch);
		if (state.git.head !== null && !/^(?:[0-9a-f]{40}|[0-9a-f]{64})$/.test(state.git.head))
			throw new Error("Invalid Git state.");
	}
	if (state.scopeChange !== undefined) brief(state.scopeChange);
	if (state.review !== undefined) brief(state.review);
	if (
		!Array.isArray(state.checks) ||
		!Array.isArray(state.required) ||
		!Array.isArray(state.references) ||
		state.checks.length > 32 ||
		state.required.length > 32 ||
		state.references.length > 32
	)
		throw new Error("Expected at most 32 checks or inputs.");
	for (const item of state.related ?? []) {
		label(item.key);
		if (
			!digestPattern.test(item.fingerprint) ||
			!/^[0-9a-f]{12}$/.test(item.revision) ||
			!/^(?:[0-9a-f]{40}|[0-9a-f]{64})$/.test(item.head)
		)
			throw new Error("Invalid related scope.");
	}
	for (const key of state.required) label(key);
	for (const item of state.references) {
		referencePath(item.path);
		if (!digestPattern.test(item.digest)) throw new Error("Invalid reference.");
	}
	for (const check of state.checks) {
		label(check.name);
		if (
			!["biome", "test", "types", "build"].includes(check.check) ||
			![
				"passed",
				"failed",
				"stale",
				"cancelled",
				"running",
				"unavailable",
				"invalid-report",
				"error",
				"interrupted",
			].includes(check.status) ||
			typeof check.verified !== "boolean" ||
			typeof check.portable !== "boolean"
		)
			throw new Error("Invalid measurement.");
		for (const value of [check.inputs, check.project, check.selection?.digest, check.fileDigest])
			if (value !== undefined && !digestPattern.test(value)) throw new Error("Invalid fingerprint.");
		if (
			check.basis &&
			![check.basis.git, check.basis.source, check.basis.task, check.basis.scope].every((v) => digestPattern.test(v))
		)
			throw new Error("Invalid measurement basis.");
		if (check.reason !== undefined) label(check.reason);
		if (check.version !== undefined) brief(check.version);
		for (const value of check.limitations ?? []) label(value);
		for (const file of check.files ?? []) referencePath(file);
		if (check.selection) {
			if (!check.profile || !digestPattern.test(check.selection.digest) || !check.selection.passes.length)
				throw new Error("Invalid selection.");
			for (const executable of check.selection.executables) {
				referencePath(executable.path);
				if (typeof executable.bundle !== "boolean") throw new Error("Invalid executable reference.");
			}
			for (const pass of check.selection.passes) {
				label(pass.name);
				if (!pass.files.length) throw new Error("Empty selection.");
				for (const path of pass.files) referencePath(path);
				for (const flag of pass.flags) if (!/^--[\w-]+(?:=\d+)?$/.test(flag)) throw new Error("Invalid flag.");
			}
		}
		if (check.file !== undefined) referencePath(check.file);
		if (check.profile !== undefined) label(check.profile);
		if (
			check.reusableSelection !== undefined &&
			(check.reusableSelection !== true || !check.profile || !check.selection)
		)
			throw new Error("Invalid profile evidence.");
		if (check.artifact !== undefined) {
			referencePath(check.artifact);
			if (check.check !== "build" || (check.status === "passed" && !check.artifactDigest))
				throw new Error("Invalid build artifact.");
		}
		if (check.artifactDigest !== undefined && (!check.artifact || !digestPattern.test(check.artifactDigest)))
			throw new Error("Invalid artifact digest.");
	}
}
