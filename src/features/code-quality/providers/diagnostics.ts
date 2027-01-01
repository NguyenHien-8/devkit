import { count, type Diagnostics, type Finding, type Output } from "../domain/reports.ts";

function position(value: unknown) {
	const n = count(value);
	if (!n) throw new Error("Invalid diagnostic position.");
	return n;
}

export function biomeReport({ stdout: text }: Output): Diagnostics {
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

export function typeDiagnostics(output: Output): Diagnostics {
	const text = Bun.stripANSI([output.stdout, output.stderr].join("\n"));
	const findings: Finding[] = [];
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

export function testDiagnostics(output: Output): Diagnostics {
	const text = Bun.stripANSI(output.stderr);
	const findings: Finding[] = [];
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
	return { findings, summary, fileCount: count(Number(total[2])) };
}
