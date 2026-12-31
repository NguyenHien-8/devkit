import { validateJUnit } from "./junit.ts";
export type Check = "biome" | "types" | "test";
export type Output = {
	stdout: string;
	stderr: string;
	exitCode: number;
	incomplete?: boolean;
	junit?: string;
	limitExceeded?: boolean;
};
export type Finding = {
	severity: string;
	message: string;
	path?: string;
	line?: number;
	column?: number;
	rule?: string;
};

export function count(value: unknown): number {
	if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 0) throw new Error("Invalid report count.");
	return value;
}

function position(value: unknown) {
	const n = count(value);
	if (!n) throw new Error("Invalid diagnostic position.");
	return n;
}

function biomeReport(text: string) {
	const report = JSON.parse(text);
	const { summary, diagnostics } = report;
	if (!Array.isArray(diagnostics) || count(summary.diagnosticsNotPrinted)) throw new Error("Incomplete Biome report.");
	const findings: Finding[] = diagnostics.map(({ severity, message, category, location }) => {
		if (typeof message !== "string" || !["fatal", "error", "warning", "info", "hint"].includes(severity))
			throw new Error("Invalid Biome diagnostic.");
		if (category != null && typeof category !== "string") throw new Error("Invalid diagnostic category.");
		if (location != null) {
			if (
				typeof location !== "object" ||
				Array.isArray(location) ||
				(location.path != null &&
					(typeof location.path !== "string" || !location.path.trim() || location.path.includes("\0")))
			)
				throw new Error("Invalid diagnostic location.");
			for (const p of [location.start, location.end])
				if (p != null) {
					if (p.line !== 0 || p.column !== 0) {
						position(p.line);
						position(p.column);
					}
				}
			if (
				location.end &&
				(!location.start ||
					location.end.line < location.start.line ||
					(location.end.line === location.start.line && location.end.column < location.start.column))
			)
				throw new Error("Invalid diagnostic range.");
		}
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
		warnings !== findings.filter((f) => f.severity === "warning").length ||
		(summary.infos !== undefined && count(summary.infos) !== findings.filter((f) => f.severity === "info").length)
	)
		throw new Error("Inconsistent Biome totals.");
	return { findings, summary: { errors, warnings, checked: count(summary.unchanged) } };
}

export function normalize(
	check: Check,
	output: Output,
	selection?: { root: string; files: string[] },
): { findings: Finding[]; summary: Record<string, number> } {
	if (output.incomplete) throw new Error("Output stream did not close.");
	if (check === "biome") return biomeReport(output.stdout);
	const text = Bun.stripANSI(check === "test" ? output.stderr : [output.stdout, output.stderr].join("\n"));
	const findings: Finding[] = [];
	if (check === "types") {
		for (const match of text.matchAll(/^(?:(.+)\((\d+),(\d+)\): )?(error|warning) (TS\d+): (.+)$/gm)) {
			findings.push({
				path: match[1],
				line: match[2] ? position(Number(match[2])) : undefined,
				column: match[3] ? position(Number(match[3])) : undefined,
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
	const total = /^Ran (\d+) tests? across (\d+) files?\./m.exec(text.slice(result.index + result[0].length));
	if (
		!total ||
		!Number(total[2]) ||
		(!failed && !Number(result[1])) ||
		Number(total[1]) !== result.slice(1).reduce((n, x) => n + Number(x ?? 0), 0)
	)
		throw new Error("Inconsistent test counts.");
	if (failed)
		// Bun repeats failures in its final recap. Keep at most the declared count.
		for (const match of Array.from(text.matchAll(/^\(fail\) (.+)$/gm)).slice(-failed))
			findings.push({ severity: "error", message: match[1] ?? "" });
	const summary = {
		passed: count(Number(result[1])),
		skipped: count(Number(result[2] ?? 0)),
		todo: count(Number(result[3] ?? 0)),
		failed,
	};
	if (selection) validateJUnit(output.junit ?? "", selection.root, selection.files, summary, count(Number(total[2])));
	return { findings, summary };
}
