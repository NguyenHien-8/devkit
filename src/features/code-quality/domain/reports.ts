export type Check = "biome" | "types" | "test";
export type Output = { stdout: string; stderr: string; exitCode: number };
export type Finding = {
	severity: string;
	message: string;
	path?: string;
	line?: number;
	column?: number;
	rule?: string;
};

function count(value: unknown): number {
	if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 0) throw new Error("Invalid report count.");
	return value;
}

function biomeReport(text: string) {
	const report = JSON.parse(text);
	const { summary, diagnostics } = report;
	if (!Array.isArray(diagnostics) || count(summary.diagnosticsNotPrinted)) throw new Error("Incomplete Biome report.");
	const findings: Finding[] = diagnostics.map(({ severity, message, category, location }) => {
		if (typeof message !== "string" || !["fatal", "error", "warning", "info", "hint"].includes(severity))
			throw new Error("Invalid Biome diagnostic.");
		return {
			severity,
			message,
			rule: category,
			path: location?.path,
			line: location?.start?.line,
			column: location?.start?.column,
		};
	});
	const errors = count(summary.errors);
	const warnings = count(summary.warnings);
	if (
		errors !== findings.filter((f) => f.severity === "error" || f.severity === "fatal").length ||
		warnings !== findings.filter((f) => f.severity === "warning").length
	)
		throw new Error("Inconsistent Biome totals.");
	return { findings, summary: { errors, warnings, checked: count(summary.unchanged) } };
}

export function normalize(check: Check, output: Output): { findings: Finding[]; summary: Record<string, number> } {
	if (check === "biome") return biomeReport(output.stdout);
	const text = Bun.stripANSI(check === "test" ? output.stderr : [output.stdout, output.stderr].join("\n"));
	const findings: Finding[] = [];
	if (check === "types") {
		for (const match of text.matchAll(/^(?:(.+)\((\d+),(\d+)\): )?(error|warning) (TS\d+): (.+)$/gm)) {
			findings.push({
				path: match[1],
				line: match[2] ? Number(match[2]) : undefined,
				column: match[3] ? Number(match[3]) : undefined,
				severity: match[4] ?? "error",
				rule: match[5],
				message: match[6] ?? "",
			});
		}
		if (output.exitCode && !findings.length)
			findings.push({ severity: "error", message: "Project type check failed. See raw output." });
		return { findings, summary: { errors: findings.filter((f) => f.severity === "error").length } };
	}
	// Bun writes its terminal summary to stderr. Test output may also contain count-like text.
	const totals = /^\s*(\d+) pass\r?\n(?:\s*(\d+) skip\r?\n)?(?:\s*(\d+) todo\r?\n)?\s*(\d+) fail\s*$/gm;
	const result = Array.from(text.matchAll(totals)).at(-1);
	if (!result) throw new Error("Missing Bun test totals.");
	const failed = count(Number(result[4]));
	if (failed)
		for (const match of text.matchAll(/^\(fail\) (.+)$/gm))
			findings.push({ severity: "error", message: match[1] ?? "" });
	return {
		findings,
		summary: {
			passed: count(Number(result[1])),
			skipped: count(Number(result[2] ?? 0)),
			todo: count(Number(result[3] ?? 0)),
			failed,
		},
	};
}

// A single Bun invocation owns the report. Keep its SF paths and counts verbatim.
// Never sum independent test runs or duplicate source records.
export function coverageReport(lcov: string) {
	const files: { path: string; lines: number; covered: number }[] = [];
	const seen = new Set<string>();
	for (const block of lcov.trim().split(/^end_of_record\r?$/m)) {
		if (!block.trim()) continue;
		const paths = Array.from(block.matchAll(/^SF:(.+)$/gm));
		const path = paths[0]?.[1];
		if (!path || paths.length !== 1 || seen.has(path)) throw new Error("Invalid or duplicate LCOV source.");
		seen.add(path);
		const lines = new Map<number, number>();
		for (const row of block.split(/\r?\n/)) {
			if (!row.startsWith("DA:")) continue;
			const match = /^DA:(\d+),(\d+)$/.exec(row);
			const line = count(Number(match?.[1]));
			if (!line || lines.has(line)) throw new Error("Invalid LCOV line.");
			lines.set(line, count(Number(match?.[2])));
		}
		const covered = [...lines.values()].filter((n) => n > 0).length;
		const totals = block.split(/\r?\n/).filter((row) => /^L[FH]:/.test(row));
		if (totals.length !== 2 || !totals.includes("LF:" + lines.size) || !totals.includes("LH:" + covered))
			throw new Error("Inconsistent LCOV totals.");
		files.push({ path, lines: lines.size, covered });
	}
	if (!files.length || !lcov.trimEnd().endsWith("end_of_record")) throw new Error("Incomplete LCOV report.");
	return { lcov, files };
}
