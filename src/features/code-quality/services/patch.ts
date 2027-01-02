import { relative } from "node:path";
import { localGit, readOnlyGitEnvironment } from "../../../../shared/git.ts";
import type { aggregateCoverage } from "../domain/campaign.ts";
import { type Change, type Diff, type Hunk, originalLine } from "../domain/correspondence.ts";
import { execute } from "./execute.ts";
import { checkoutParent } from "./scope.ts";

const revision = /^(?:[a-f0-9]{40}|[a-f0-9]{64})$/;
export async function git(root: string, args: string[], signal: AbortSignal) {
	const parent = checkoutParent(root);
	if (!parent) throw Error("Missing checkout.");
	const deadline = AbortSignal.any([signal, AbortSignal.timeout(15000)]);
	const top = await execute(root, [localGit(), "rev-parse", "--show-toplevel"], deadline, readOnlyGitEnvironment);
	if (top.exitCode !== 0 || top.incomplete || relative(parent, top.stdout.trimEnd()))
		throw Error("Unexpected Git checkout.");
	const output = await execute(
		root,
		[localGit(), "--no-replace-objects", ...args],
		deadline,
		{ ...readOnlyGitEnvironment, GIT_NO_LAZY_FETCH: "1", LC_ALL: "C" },
		{ remaining: 16 * 1024 * 1024 },
	);
	signal.throwIfAborted();
	if (
		output.exitCode !== 0 ||
		output.incomplete ||
		output.stdout.includes("\ufffd") ||
		output.stderr.includes("rename detection was skipped")
	)
		throw new Error("Git history unavailable or diff limit exceeded.");
	return output.stdout;
}
function validateRefs(base: string, candidate: string) {
	if (!revision.test(base) || !revision.test(candidate)) throw new Error("Require full Git revisions.");
}
export async function commonBase(root: string, base: string, candidate: string, signal: AbortSignal) {
	validateRefs(base, candidate);
	const result = (await git(root, ["merge-base", "--all", base, candidate], signal)).trim();
	if (!revision.test(result)) throw new Error("Ambiguous merge base.");
	return result;
}

// Pair NUL-delimited raw names with patch sections in the same Git output.
// Never split or unquote human-readable headers to recover a path.
export async function revisionDiff(root: string, base: string, candidate: string, signal: AbortSignal): Promise<Diff> {
	validateRefs(base, candidate);
	const raw = await git(
		root,
		[
			"diff",
			"--no-ext-diff",
			"--no-textconv",
			"--relative",
			"--no-color",
			"--ignore-submodules=none",
			"--no-abbrev",
			"--raw",
			"-z",
			"--patch",
			"-U0",
			"--inter-hunk-context=0",
			"--diff-algorithm=myers",
			"--find-renames=50%",
			"-l512",
			base,
			candidate,
			"--",
			".",
		],
		signal,
	);
	const changes = new Map<string, Change>();
	if (!raw) return { base, candidate, changes };
	const boundary = raw.indexOf("\0\0");
	if (boundary < 0) throw new Error("Invalid Git patch.");
	const fields = raw.slice(0, boundary).split("\0");
	const sections = raw.slice(boundary + 2).split(/^diff --git /m);
	const identities = new Map<string, Change[]>();
	let index = 1;
	for (let i = 0; i < fields.length; ) {
		const header = /^:(\d+) (\d+) ([a-f0-9]+) ([a-f0-9]+) ([ADMT]|R\d+)$/.exec(fields[i++] ?? "");
		const type = header?.[5]?.[0];
		const from = fields[i++];
		const path = type === "R" ? fields[i++] : from;
		const section = sections[index++];
		if (!header || !type || !from || !path || !section || changes.has(path)) throw new Error("Ambiguous patch.");
		const hunks: Hunk[] = [];
		for (const match of section.matchAll(/^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/gm)) {
			const removed = Number(match[2] ?? 1);
			const count = Number(match[4] ?? 1);
			hunks.push({
				old: Number(match[1]) + Number(!removed),
				removed,
				start: Number(match[3]) + Number(!count),
				count,
			});
		}
		const binary =
			type === "T" ||
			/^Binary files /m.test(section) ||
			[header[1], header[2]].some((m) => m !== "000000" && !m?.startsWith("100"));
		const change = {
			from,
			path,
			type,
			hunks,
			binary,
			ambiguous: !hunks.length && header[3] !== header[4] && !binary && !(type === "A" || type === "D"),
		};
		changes.set(path, change);
		for (const [side, oid] of [
			["old", header[3]],
			["new", header[4]],
		] as const) {
			if (type !== "R" && type !== (side === "old" ? "D" : "A")) continue;
			const key = side + oid;
			const group = identities.get(key) ?? [];
			group.push(change);
			identities.set(key, group);
		}
	}
	if (index !== sections.length) throw new Error("Unmatched patch section.");
	for (const group of identities.values())
		if (group.length > 1 && group.some((c) => c.type === "R")) for (const c of group) c.ambiguous = true;
	return { base, candidate, changes };
}

export async function patchCoverage(
	root: string,
	base: string,
	candidate: string,
	report: ReturnType<typeof aggregateCoverage>,
	signal: AbortSignal,
	pkg = ".",
) {
	const { changes } = await revisionDiff(root, base, candidate, signal);
	const files = new Map(report.sources.map((s) => [s.path, s]));
	const units = new Map(report.units.map((u) => [u.path, u.lines]));
	let added = 0;
	let removed = 0;
	let renamed = 0;
	let unresolved = 0;
	let lines = 0;
	let covered = 0;
	for (const change of changes.values()) {
		if (change.type === "D") {
			removed++;
			continue;
		}
		if (change.type === "A") added++;
		if (change.type === "R") renamed++;
		const file = pkg === "." ? change.path : pkg + "/" + change.path;
		if (!files.has(file)) continue;
		const hits = units.get(file);
		if (change.binary || change.ambiguous) {
			unresolved++;
			continue;
		}
		if (!change.hunks.length && change.type !== "A") continue;
		if (!hits?.length) {
			unresolved++;
			continue;
		}
		for (const [line, hit] of hits)
			if (originalLine(change, line) === null) {
				lines++;
				if (hit) covered++;
			}
	}
	return { base, candidate, added, removed, renamed, unresolved, lines, covered };
}
