import type { LineMap } from "./coverage.ts";

type ModuleName = "core" | "architecture" | "scanners" | "tooling";
type Source = { path: string; module: ModuleName; supported: boolean };

const javascript = /\.(?:[cm]?[jt]s|[jt]sx)$/i;
const native = /\.(?:go|cs|java|kt|rs|scala|swift|dart|py|sh|ps1|bash|fish)$|^completions\/_devkit$/i;

// A catalog of source candidates, independent of what a particular Bun VM loaded.
// Only runtime line evidence can establish an executable line count.
export function productionFiles(paths: string[]) {
	const files: Source[] = [];
	for (const path of [...new Set(paths)].sort()) {
		if (!javascript.test(path) && !native.test(path)) continue;
		if (
			/(?:^|\/)(?:node_modules|dist|coverage|vendor|generated|test|tests|__tests__|fixtures|target|obj|\.git)(?:\/|$)/.test(
				path,
			) ||
			/(?:\.d|[._](?:test|spec))\.[^.]+$/.test(path)
		)
			continue;
		if (/[\0\r\n\\]/.test(path) || path.startsWith("/") || path.split("/").some((p) => !p || p === ".." || p === "."))
			throw new Error("Invalid source identity.");
		const module = path.startsWith("engines/groma/plugins/")
			? "scanners"
			: path.startsWith("engines/groma/")
				? "architecture"
				: /^(?:scripts|tools|completions)\//.test(path)
					? "tooling"
					: "core";
		files.push({ path, module, supported: javascript.test(path) });
	}
	return files;
}

type FileEvidence = Omit<Source, "supported"> &
	({ status: "unmeasured" | "unsupported" } | { status: "measured" | "uncovered"; lines: number; covered: number });

export function coverageInventory(files: Source[], records: LineMap) {
	const totals = { measured: 0, uncovered: 0, unmeasured: 0, unsupported: 0, lines: 0, covered: 0 };
	const sources: FileEvidence[] = [];
	const output: string[] = [];
	for (const { path, module, supported } of files) {
		const lines = records.get(path);
		if (!supported || !lines?.size) {
			const status = supported ? "unmeasured" : "unsupported";
			totals[status]++;
			sources.push({ path, module, status });
			continue;
		}
		let covered = 0;
		output.push("TN:", `SF:${path}`);
		for (const line of [...lines.keys()].sort((a, b) => a - b)) {
			const hit = lines.get(line) ? 1 : 0;
			covered += hit;
			output.push(`DA:${line},${hit}`);
		}
		output.push(`LF:${lines.size}`, `LH:${covered}`, "end_of_record");
		const status = covered ? "measured" : "uncovered";
		totals[status]++;
		totals.lines += lines.size;
		totals.covered += covered;
		sources.push({ path, module, status, lines: lines.size, covered });
	}
	return { sources, totals, lcov: output.length ? `${output.join("\n")}\n` : undefined };
}
