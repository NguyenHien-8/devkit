import type { Decision } from "../domain/coverage-gates";
import { type Navigation, Pager, type View } from "./controls";

const readable = (s: string) =>
	s
		.replace(/([a-z])([A-Z])/g, "$1 $2")
		.replaceAll("-", " ")
		.toLowerCase();
function conditionName(c: Decision) {
	const id = c.id.slice(c.origin.length + 1);
	const target = id.startsWith(c.kind + " ") ? id.slice(c.kind.length + 1) : undefined;
	return {
		name: readable(target || id === c.kind ? c.kind : id),
		target: target ?? (c.kind === "scope" || c.kind === "source" ? String(c.threshold) : c.scope),
	};
}
function value(v: Decision["observed"], kind: string) {
	if (v === null) return "—";
	const pct = [
		"coverage",
		"measurement",
		"patch",
		"noCoverageRegression",
		"minCoverage",
		"minMeasurement",
		"minPatchCoverage",
		"moduleCoverage",
	].includes(kind);
	return (
		(typeof v === "number" ? Number(v.toFixed(3)) : v) + (pct && (typeof v === "number" || /\d$/.test(v)) ? "%" : "")
	);
}
export function Gates({ data, nav }: { data: View<"gates">; nav: Navigation }) {
	const { assessment: a } = data;
	const blocked = a.verdict === "blocked";
	const warnings = a.limitations.filter((l) => l !== data.reason && !data.current.limitations?.includes(l));
	return (
		<>
			<div className="dq-verdict">
				<div>
					<strong>Historical coverage verdict</strong>
					<span className="dq-tag" data-status={blocked ? "failed" : "passed"}>
						{a.verdict}
					</span>
					<span>{a.total} conditions</span>
				</div>
				<p>Saved snapshot evaluated under the selected policy. This verdict cannot replace a fresh verification.</p>
				{warnings.length > 0 && <span data-status="unavailable">{warnings.map(readable).join(" · ")}</span>}
			</div>
			{a.total === 0 ? (
				<p className="dq-note">No coverage conditions configured for this profile.</p>
			) : (
				<div className="dq-scroll">
					<table className="dq-gates">
						<thead>
							<tr>
								<th>Gate</th>
								<th>Target</th>
								<th>Observed</th>
								<th>Threshold</th>
								<th>Severity</th>
								<th>Decision</th>
							</tr>
						</thead>
						<tbody>
							{a.conditions.map((c) => {
								const { name, target } = conditionName(c);
								const blocking = c.severity === "blocking";
								return (
									<tr key={JSON.stringify([c.id, c.origin, c.scope, c.metric, c.kind])}>
										<td data-label="Gate">
											<strong title={c.id}>{name}</strong>
											<small>
												{c.origin} · {c.metric}
												{name !== readable(c.kind) && " · " + readable(c.kind)}
											</small>
										</td>
										<td data-label="Target">
											<code>{target}</code>
											{target !== c.scope && c.scope !== "repository" && <small>{c.scope}</small>}
										</td>
										<td data-label="Observed" title={c.observed === null ? undefined : String(c.observed)}>
											{value(c.observed, c.kind)}
											{c.denominator !== null && <small>of {c.denominator}</small>}
										</td>
										<td data-label="Threshold">
											{c.kind === "scope" || c.kind === "source" ? "present" : value(c.threshold, c.kind)}
										</td>
										<td data-label="Severity">
											<span className="dq-tag" data-status={blocking ? "unavailable" : undefined}>
												{c.severity}
											</span>
										</td>
										<td data-label="Decision">
											<span
												title={readable(c.reason)}
												className="dq-tag"
												data-status={c.state === "incomparable" ? "unavailable" : c.state}
											>
												{readable(c.state)}
											</span>
											{c.reason !== "met" && !warnings.includes(c.reason) && <small>{readable(c.reason)}</small>}
										</td>
									</tr>
								);
							})}
						</tbody>
					</table>
				</div>
			)}
			<Pager nav={nav} total={a.total} limit={data.limit} />
		</>
	);
}
