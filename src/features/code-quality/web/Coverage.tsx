import { useMemo } from "react";
import { ChevronLeftIcon } from "../../../shared/web/components/ui/icons";
import { TOKEN_CLASS, tokenizedLines } from "../../../shared/web/lib/code-tokens";
import { CoverageHistory } from "./CoverageHistory";
import { CoverageMap, tone } from "./CoverageMap";
import { type Navigation, Pager, Picker, percent, type View } from "./controls";
import { FileSearch } from "./FileSearch";

type Data = View<"coverage">;
export function Coverage({ data, nav }: { data: Data; nav: Navigation }) {
	const { go, params: p } = nav;
	const { rows, subtotal, total } = data.breakdown;
	const group = p.get("group") ?? "tree";
	const path = p.get("path") ?? "";
	const metric = p.get("metric") ?? "lines";
	const drill = (kind: string, name: string) =>
		go(kind === "file" ? { file: name } : kind === "tree" ? { path: name } : { [kind]: name, group: "file" });
	const change = (group: string) => go({ group, module: "", component: "" });
	return (
		<>
			<div className="dq-metrics">
				{data.metrics.map((m) => (
					<button
						type="button"
						key={m.key}
						data-tone={tone(m.percent)}
						aria-pressed={metric === m.key}
						onClick={() => go({ metric: m.key })}
					>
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
				<CoverageHistory points={data.trend} nav={nav} />
				<CoverageMap data={data} nav={nav} />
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
						<FileSearch nav={nav} data={data} />
					</div>
					{(path || p.has("module") || p.has("component")) && (
						<nav className="dq-crumbs" aria-label="Coverage path">
							<button
								type="button"
								aria-label="Back to root"
								title="Back to root"
								onClick={() => go({ group: "tree", path: "", module: "", component: "" })}
							>
								<ChevronLeftIcon />
							</button>
							{path.length > 0 &&
								path.split("/").map((name, i, parts) => {
									const target = parts.slice(0, i + 1).join("/");
									return (
										<button key={target} type="button" onClick={() => go({ path: target })}>
											/ {name}
										</button>
									);
								})}
							{p.get("module") ?? p.get("component")}
						</nav>
					)}
					{group === "component" && (
						<p>
							{data.components
								? "Files may have more than one component. Subtotals count each file once."
								: "Ownership requires a clean, matching revision with an architecture map."}
						</p>
					)}
					<div className="dq-results">
						<div className="dq-scroll" inert={nav.busy}>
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
													p.get("sort") === key
														? p.get("direction") === "desc"
															? "descending"
															: "ascending"
														: undefined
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
									{!rows.length && (
										<tr>
											<td colSpan={6}>No files match the selected filters.</td>
										</tr>
									)}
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
												{(!r.found || r.states.length > 1) && <small>{r.states.join(", ")}</small>}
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
					</div>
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
			<div className="dq-tools dq-source-head">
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
