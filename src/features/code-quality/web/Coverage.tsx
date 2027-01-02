import { useMemo } from "react";
import { TOKEN_CLASS, tokenizedLines } from "../../../shared/web/lib/code-tokens";
import { type Navigation, Pager, Picker, percent, Search, Trend, type View } from "./controls";

type Data = View<"coverage">;
const tone = (n: number | null) => (n === null ? "muted" : n >= 80 ? "good" : n >= 50 ? "mid" : "low");
function arc(x: number, y: number, r: number, t: number) {
	const point = (a: number, d: number) => [110 + Math.sin(a) * d, 110 - Math.cos(a) * d].join(" ");
	const flag = y - x > Math.PI ? 1 : 0;
	return [
		"M",
		point(x, r),
		"A",
		r,
		r,
		0,
		flag,
		1,
		point(y, r),
		"L",
		point(y, t),
		"A",
		t,
		t,
		0,
		flag,
		0,
		point(x, t),
		"Z",
	].join(" ");
}
function Sunburst({ data, nav }: { data: Data; nav: Navigation }) {
	const { subtotal, chart } = data.breakdown;
	const slices = chart.flatMap((w, i) => {
		const before = chart.slice(0, i).reduce((n, e) => n + e.found, 0);
		return [
			{ ...w, before, inner: true },
			...w.children.map((v, j) => ({
				...v,
				before: before + w.children.slice(0, j).reduce((n, e) => n + e.found, 0),
				inner: false,
			})),
		];
	});
	const a = (2 * Math.PI) / Math.max(1, subtotal.found);
	return (
		<div className="dq-sun">
			<svg viewBox="0 0 220 220" aria-label="Tracked units by folder and file">
				{!slices.length && <circle cx="110" cy="110" r="68" stroke="var(--color-line)" strokeWidth="24" fill="none" />}
				{slices.map((s) => {
					const key = s.folder ? "path" : "file";
					const url = new URLSearchParams(nav.params);
					url.set(key, s.name);
					url.delete("offset");
					const title = s.name + " · " + s.hit + "/" + s.found + " · " + percent(s.percent);
					return (
						<a
							key={s.name}
							href={"?" + url}
							aria-label={title}
							onClick={(e) => {
								e.preventDefault();
								nav.go({ [key]: s.name });
							}}
						>
							<title>{title}</title>
							<path
								data-tone={tone(s.percent)}
								opacity={s.inner ? 1 : 0.78}
								d={arc(a * s.before, a * (s.before + s.found) - 0.000001, s.inner ? 72 : 106, s.inner ? 43 : 72)}
							/>
						</a>
					);
				})}
				<text x="110" y="110" textAnchor="middle" className="dq-total">
					{percent(subtotal.percent)}
				</text>
				<text x="110" y="126" textAnchor="middle">
					Selection
				</text>
			</svg>
			<div>
				{chart.slice(0, 6).map((s) => (
					<button type="button" key={s.name} onClick={() => nav.go({ [s.folder ? "path" : "file"]: s.name })}>
						<i data-tone={tone(s.percent)} />
						{s.name.split("/").at(-1)} <b>{percent(s.percent)}</b>
					</button>
				))}
			</div>
		</div>
	);
}
export function Coverage({ data, nav }: { data: Data; nav: Navigation }) {
	const { go, params: p } = nav;
	const { rows, subtotal, total } = data.breakdown;
	const group = p.get("group") ?? "tree";
	const path = p.get("path") ?? "";
	const metric = p.get("metric") ?? "lines";
	const drill = (kind: string, name: string) =>
		go(kind === "file" ? { file: name } : kind === "tree" ? { path: name } : { [kind]: name, group: "file" });
	const change = (group: string) => go({ group, path: "", module: "", component: "", package: "" });
	return (
		<>
			<div className="dq-modes">
				{[
					["tree", "Overview"],
					["profile", "Profiles"],
					["component", "Components"],
				].map(([value = "", name]) => (
					<button
						key={value}
						type="button"
						aria-pressed={value === group || (value === "tree" && !["profile", "component"].includes(group))}
						onClick={() => change(value)}
					>
						{name}
					</button>
				))}
			</div>
			<div className="dq-metrics">
				{data.metrics.map((m) => (
					<button type="button" key={m.key} aria-pressed={metric === m.key} onClick={() => go({ metric: m.key })}>
						<span>{m.key}</span>
						<strong>{percent(m.percent)}</strong>
						{m.delta !== null && (
							<b>
								{m.delta > 0 ? "+" : ""}
								{m.delta.toFixed(2)} pp
							</b>
						)}
						<progress max={100} value={m.percent ?? 0} aria-label={m.key} />
						<small>{m.found ? m.hit + " of " + m.found + " covered" : "No measurement"}</small>
					</button>
				))}
			</div>
			<div className="dq-graphs">
				<Trend points={data.trend} nav={nav} field="snapshot" />
				<Sunburst data={data} nav={nav} />
			</div>
			{group === "profile" ? (
				<div className="dq-scroll">
					<table>
						<thead>
							<tr>
								<th>Profile</th>
								<th>Revision</th>
								<th>Tracked</th>
								<th>Covered</th>
								<th>Coverage</th>
							</tr>
						</thead>
						<tbody>
							{data.trend.map((s) => (
								<tr key={s.id}>
									<td>
										<button type="button" onClick={() => go({ snapshot: s.id, group: "tree" })}>
											{s.profile ?? "Direct run"} · {new Date(s.at).toLocaleString()}
										</button>
									</td>
									<td>{s.revision?.slice(0, 10)}</td>
									<td>{s.found ?? "—"}</td>
									<td>{s.hit ?? "—"}</td>
									<td>{percent(s.percent)}</td>
								</tr>
							))}
						</tbody>
					</table>
				</div>
			) : (
				<>
					<div className="dq-tools">
						{[
							["tree", "Code tree"],
							["file", "File list"],
							["package", "Packages"],
							["module", "Modules"],
						].map(([value = "", name]) => (
							<button key={value} type="button" aria-pressed={group === value} onClick={() => change(value)}>
								{name}
							</button>
						))}
						<Picker
							nav={nav}
							field="state"
							label="State"
							values={[
								"covered",
								"partial",
								"uncovered",
								"unmeasured",
								"unavailable",
								"unsupported",
								"excluded",
								"conflict",
							]}
						/>
						<Search nav={nav} placeholder="Search files" />
					</div>
					<nav className="dq-crumbs" aria-label="Coverage path">
						<button type="button" onClick={() => change("tree")}>
							Repository
						</button>
						{path?.split("/").map((name, i, parts) => {
							const target = parts.slice(0, i + 1).join("/");
							return (
								<button key={target} type="button" onClick={() => go({ path: target })}>
									/ {name}
								</button>
							);
						})}
						{p.get("module") ?? p.get("component")}
					</nav>
					{group === "component" && (
						<p>
							{data.components
								? "Files may have more than one component. Subtotals count each file once."
								: "Ownership requires a clean, matching revision with an architecture map."}
						</p>
					)}
					<div className="dq-scroll">
						<table>
							<thead>
								<tr>
									{[
										["name", "Files"],
										["found", "Tracked"],
										["hit", "Covered"],
										["", "Partial"],
										["missed", "Missed"],
										["percent", "Coverage %"],
									].map(([key = "", title]) => (
										<th
											key={title}
											aria-sort={
												p.get("sort") === key ? (p.get("direction") === "desc" ? "descending" : "ascending") : undefined
											}
										>
											{key ? (
												<button
													type="button"
													onClick={() =>
														go({
															sort: key,
															direction: p.get("sort") === key && p.get("direction") === "desc" ? "asc" : "desc",
														})
													}
												>
													{title} {p.get("sort") === key ? (p.get("direction") === "desc" ? "↓" : "↑") : ""}
												</button>
											) : (
												title
											)}
										</th>
									))}
								</tr>
							</thead>
							<tbody>
								{rows.map((r) => (
									<tr key={r.name}>
										<td>
											<button type="button" onClick={() => drill(r.kind, r.name)}>
												{r.kind === "tree" && (
													<svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16">
														<path fill="currentColor" d="M1 3h5l2 2h7v8H1z" />
													</svg>
												)}
												{r.name.slice(r.name.startsWith(path + "/") ? path.length + 1 : 0)}
											</button>
											{(!r.found || r.states.length > 1) && <small> · {r.states.join(", ")}</small>}
										</td>
										<td>{r.found || "—"}</td>
										<td>{r.found ? r.hit : "—"}</td>
										<td title="Hit lines with known branch misses">{r.partial ?? "—"}</td>
										<td>{r.found ? r.missed : "—"}</td>
										<td>
											{r.percent !== null && (
												<progress value={r.percent} max={100} aria-label={r.name} data-tone={tone(r.percent)} />
											)}{" "}
											{percent(r.percent)}
										</td>
									</tr>
								))}
							</tbody>
							<tfoot>
								<tr>
									<th>Subtotal · {subtotal.files} files</th>
									<td>{subtotal.found}</td>
									<td>{subtotal.hit}</td>
									<td>{subtotal.partial ?? "—"}</td>
									<td>{subtotal.found - subtotal.hit}</td>
									<td>{percent(subtotal.percent)}</td>
								</tr>
							</tfoot>
						</table>
					</div>
					<Pager nav={nav} total={total} limit={data.limit} />
				</>
			)}
		</>
	);
}
export function Source({ data, nav }: { data: View<"source">; nav: Navigation }) {
	const s = data.source;
	const highlighted = useMemo(
		() => (s ? tokenizedLines(s.rows.map((row) => row.text).join("\n") + "\n", s.path) : []),
		[s],
	);
	return (
		<>
			<div className="dq-tools">
				<button type="button" onClick={() => nav.go({ file: "", line: "", side: "" })}>
					← Results
				</button>
				<code>{s?.path ?? nav.params.get("file")}</code>
				{data.baseline && (
					<button
						type="button"
						onClick={() => nav.go({ side: nav.params.get("side") === "base" ? "" : "base", line: 1 })}
					>
						{nav.params.get("side") === "base" ? "Candidate" : "Baseline"}
					</button>
				)}
			</div>
			{!s ? (
				<p>Source unavailable. This path has no verified text matching its measured digest.</p>
			) : (
				<>
					<div className="dq-tools">
						<span>
							{s.revision.slice(0, 10)} · {s.missed} missed · {s.lost} regressions
						</span>
						{[s.previous, s.next, s.loss].map((target, i) => (
							<button
								type="button"
								key={["previous", "next", "loss"][i]}
								disabled={!target}
								onClick={() => nav.go({ line: target })}
							>
								{["Previous miss", "Next miss", "Next regression"][i]}
							</button>
						))}
					</div>
					<div className="dq-scroll">
						<table className="dq-code">
							<thead>
								<tr>
									<th>Line</th>
									<th>Base</th>
									<th>Hits</th>
									<th>Branches</th>
									<th>Source</th>
								</tr>
							</thead>
							<tbody>
								{s.rows.map((row, i) => (
									<tr key={row.line} data-state={row.state}>
										<td>
											{row.added ? "+" : ""}
											{row.line}
										</td>
										<td>{row.before ?? "—"}</td>
										<td>{row.hits ?? "—"}</td>
										<td>{row.branches ? row.branches.hit + "/" + row.branches.found : "—"}</td>
										<td>
											<span role="img" aria-label={row.state}>
												{row.lost
													? "↓"
													: row.state === "covered"
														? "✓"
														: row.state === "missed"
															? "×"
															: row.state === "partial"
																? "◐"
																: "·"}
											</span>{" "}
											<code>
												{highlighted[i]?.tokens.map((t) => (
													<span key={t.offset} className={t.kind ? TOKEN_CLASS[t.kind] : undefined}>
														{t.text}
													</span>
												))}
												{row.truncated ? "…" : ""}
											</code>
										</td>
									</tr>
								))}
							</tbody>
						</table>
					</div>
					<div className="dq-tools">
						<button
							disabled={(s.rows[0]?.line ?? 1) <= 1}
							type="button"
							onClick={() => nav.go({ line: Math.max(1, (s.rows[0]?.line ?? 1) - data.limit) })}
						>
							Previous lines
						</button>
						<button
							type="button"
							disabled={(s.rows.at(-1)?.line ?? s.total) >= s.total}
							onClick={() => nav.go({ line: (s.rows.at(-1)?.line ?? 0) + 1 })}
						>
							Next lines
						</button>
					</div>
				</>
			)}
		</>
	);
}
