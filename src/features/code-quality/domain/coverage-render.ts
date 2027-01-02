import type { Assessment } from "./coverage-gates.ts";

export const formats = ["json", "markdown", "html", "lcov"] as const;
const sensitive =
	/(?:-----BEGIN |\bBearer\s|(?:token|secret|password|api[_-]?key)\s*[=:]|gh[pousr]_|github_pat_|AKIA[A-Z0-9]{16}|:\/\/[^/\s]+@|(?:^|\s)(?:[a-z]:[\\/]|\/)|\p{Cc}|::|##\[)/iu;
export const unsafe = (s: string) => sensitive.test(s) || s.includes("\\") || s.split("/").includes("..");
function escapeHtml(text: string) {
	return text.replace(/[&<>"']/g, (c) => "&#" + c.charCodeAt(0) + ";");
}
function cell(s: string) {
	return escapeHtml(s).replace(/[^\w ./:;&%#-]/g, (c) => "&#" + c.charCodeAt(0) + ";");
}
export function renderCoverage(value: Assessment, format: string, lcov?: string) {
	if (format === "lcov") {
		if (
			!value.verified ||
			!lcov ||
			Buffer.byteLength(lcov) > 64 * 1024 * 1024 ||
			lcov.split("\n").some((s) => s.startsWith("SF:") && unsafe(s.slice(3)))
		)
			throw Error("No safe verified line export.");
		return lcov;
	}
	if (!formats.some((f) => f === format)) throw Error("Unknown coverage report format.");
	const json = JSON.stringify(value, (_k, v) => (typeof v === "string" && unsafe(v) ? "[redacted]" : v));
	if (Buffer.byteLength(json) > 2 * 1024 * 1024) throw Error("Coverage report exceeds output budget.");
	if (format === "json") return json;
	const r: Assessment = JSON.parse(json);
	const html = format === "html";
	const blocks: string[] = [];
	function heading(label: string) {
		blocks.push(html ? "<h2>" + escapeHtml(label) + "</h2>" : "### " + cell(label));
	}
	function note(label: string) {
		blocks.push(html ? "<p>" + escapeHtml(label) + "</p>" : cell(label));
	}
	function table(columns: string[], rows: (string | number | null | undefined)[][]) {
		if (!rows.length) return;
		const row = (cells: (string | number | null | undefined)[], tag: string) =>
			html
				? "<tr>" +
					cells.map((c) => "<" + tag + ">" + escapeHtml(String(c ?? "—")) + "</" + tag + ">").join("") +
					"</tr>"
				: "| " + cells.map((c) => cell(String(c ?? "—"))).join(" | ") + " |";
		const body = rows.map((c) => row(c, "td")).join("\n");
		blocks.push(
			html
				? "<table><thead>" + row(columns, "th") + "</thead><tbody>" + body + "</tbody></table>"
				: [
						row(columns, "th"),
						row(
							columns.map(() => "---"),
							"td",
						),
						body,
					].join("\n"),
		);
	}
	heading("Native coverage — " + r.verdict);
	note([r.repository, r.revision, r.campaign, r.profile].filter(Boolean).join(" · "));
	note("Policy " + r.policy + " · " + r.id);
	note("Observation " + r.observation + " · baseline " + (r.baseline?.id ?? r.baseRevision ?? "unavailable"));
	for (const limitation of r.limitations) note(limitation);
	const line = r.metrics[0];
	if (line) note(line.hit + "/" + line.found + " reported lines");
	table(
		[
			"Metric",
			"Covered",
			"Coverage",
			"Unmeasured",
			"Unsupported",
			"Patch",
			"Lost",
			"Removed",
			"Change in units",
			"Limit",
		],
		r.metrics.map((m) => [
			m.metric,
			m.found ? m.hit + "/" + m.found : "unavailable",
			m.found ? ((100 * m.hit) / m.found).toFixed(2) + "%" : null,
			m.counts.unmeasured ?? 0,
			m.counts.unsupported ?? 0,
			m.patch?.status === "measured" ? m.patch.hit + "/" + m.patch.found : m.patch?.status,
			r.baseline && !m.reason ? m.totals.lost : null,
			r.baseline && !m.reason ? m.totals.removed : null,
			r.baseline && !m.reason ? m.totals.denominatorChange : null,
			m.reason,
		]),
	);
	heading("Conditions");
	table(
		["ID", "Scope", "Metric", "Observed", "Threshold", "Denominator", "Severity", "Result", "Reason"],
		r.conditions.map((c) => [
			c.id,
			c.scope,
			c.metric,
			c.observed,
			c.threshold,
			c.denominator,
			c.severity,
			c.state,
			c.reason,
		]),
	);
	heading("Modules");
	table(
		["Module", "Lines", "Measured", "Zero hits", "Unmeasured", "Unsupported"],
		Object.entries(r.modules)
			.sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
			.map(([name, m]) => [name, m.covered + "/" + m.lines, m.measured, m.zeroHit, m.unmeasured, m.unsupported]),
	);
	heading("Verification priorities");
	table(
		["Metric", "Location", "Finding", "Next action"],
		r.metrics.flatMap((m) =>
			m.findings.map((f) => [m.metric, f.path + (f.line ? ":" + f.line : ""), f.kind, f.recommendation]),
		),
	);
	const body = blocks.join("\n\n") + "\n";
	if (Buffer.byteLength(body) > 768 * 1024) throw Error("Coverage summary exceeds output budget.");
	if (!html) return body;
	return (
		'<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'"><title>DevKit coverage</title><style>body{background:#111315;color:#eef1f4;font:16px/1.5 system-ui;max-width:76rem;margin:auto;padding:2rem;overflow-wrap:anywhere}h1,h2{color:#67e8ce}table{display:block;overflow:auto;border-collapse:collapse}td,th{text-align:left;padding:.6rem;border-bottom:1px solid #52565c;min-width:5rem}th{background:#24292d}</style><body><h1>DevKit coverage</h1>' +
		body +
		"</body></html>"
	);
}
