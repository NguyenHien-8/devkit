import { localGit, readOnlyGitEnvironment } from "../../../../shared/git.ts";
import { readCoverage } from "../domain/coverage-readers.ts";
import type { coverageInventory } from "../domain/inventory.ts";
import { execute } from "./execute.ts";

export async function patchCoverage(
	root: string,
	base: string,
	candidate: string,
	report: ReturnType<typeof coverageInventory>,
	signal: AbortSignal,
) {
	if (![base, candidate].every((sha) => /^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(sha)))
		throw new Error("Require full Git revisions.");
	const git = async (args: string[]) => {
		const output = await execute(
			root,
			[
				localGit(),
				"diff",
				"--no-ext-diff",
				"--no-textconv",
				"--no-renames",
				"--relative",
				...args,
				base,
				candidate,
				"--",
				".",
			],
			signal,
			readOnlyGitEnvironment,
			{ remaining: 16 * 1024 * 1024 },
		);
		if (output.exitCode || output.incomplete || output.stdout.includes("\ufffd"))
			throw new Error("Cannot validate patch.");
		return output.stdout;
	};
	const names = (await git(["--name-status", "-z"])).split("\0");
	const changes = new Map<string, string>();
	for (let i = 0; i < names.length - 1; i += 2) {
		const type = names[i];
		const path = names[i + 1];
		if (!type || !path || !/^[AMD]$/.test(type) || /[\r\n"\\\t]/.test(path))
			throw new Error("Unsupported patch identity.");
		changes.set(path, type);
	}
	const files = new Map(report.sources.map((s) => [s.path, s]));
	const hits = new Map((report.lcov ? readCoverage("lcov", report.lcov) : []).map((f) => [f.path, f.lines]));
	const diff = await git(["-U0", "--no-color", "--dst-prefix=b/", "--src-prefix=a/"]);
	const seen = new Set<string>();
	let path: string | undefined;
	let lines = 0;
	let covered = 0;
	for (const row of diff.split("\n")) {
		if (row.startsWith("diff --git ")) path = undefined;
		else if (!path && row === "+++ /dev/null") path = "/dev/null";
		else if (!path && row.startsWith("+++ b/")) {
			path = row.slice(6).replace(/\t$/, "");
			if (!changes.has(path) || seen.has(path)) throw new Error("Ambiguous patch.");
			seen.add(path);
		} else if (row.startsWith("@@ ")) {
			const header = /^@@ -\d+(?:,\d+)? \+(\d+)(?:,(\d+))? @@/.exec(row);
			if (!header || !path) throw new Error("Invalid patch.");
			if (path === "/dev/null") {
				if (header[2] !== "0") throw new Error("Invalid removed source.");
				continue;
			}
			const start = Number(header[1]);
			const end = start + Number(header[2] ?? 1);
			const units = hits.get(path);
			if (units)
				for (let line = start; line < end; line++)
					if (units.has(line)) {
						lines++;
						if (units.get(line)) covered++;
					}
		}
	}
	const unresolved = [...changes].filter(
		([file, type]) => type !== "D" && files.has(file) && (!seen.has(file) || !hits.has(file)),
	).length;
	return {
		base,
		candidate,
		added: [...changes.values()].filter((v) => v === "A").length,
		removed: [...changes.values()].filter((v) => v === "D").length,
		unresolved,
		lines,
		covered,
	};
}
