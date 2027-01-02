import { Fragment, useEffect, useState } from "react";
import { type Navigation, Pager, percent, type View } from "./controls";

type ChangesData = View<"changes">;
type Row = NonNullable<ChangesData["filePage"]>["rows"][number];

function FileDetails({ row, nav, limit }: { row: Row; nav: Navigation; limit: number }) {
	const { change, details = [], path } = row;
	const notes = [...new Set(details.map((f) => f.recommendation))];
	return (
		<div className="dq-file-details">
			{change && (
				<>
					{change.from !== path && (
						<code>
							{change.from} → {path}
						</code>
					)}
					{change.binary && <span>Binary file</span>}
					{change.ambiguous && <span>Ambiguous rename</span>}
					<div className="dq-lines">
						{change.hunks.map((h) => (
							<button
								type="button"
								key={h.old + ":" + h.start}
								onClick={() =>
									nav.go({
										file: path,
										line: Math.max(1, change.type === "D" ? h.old : h.start),
										side: change.type === "D" ? "base" : "",
									})
								}
							>
								L{change.type === "D" ? h.old : h.start} · +{h.count} −{h.removed}
							</button>
						))}
					</div>
					{change.hunkCount > change.hunks.length && (
						<small>
							First {change.hunks.length} of {change.hunkCount} hunks
						</small>
					)}
				</>
			)}
			{row.kinds.map((kind) => {
				const group = details.filter((f) => f.kind === kind);
				return group.length ? (
					<div key={kind} className="dq-lines">
						<strong>{kind.replaceAll("-", " ")}</strong>
						{group.map((f) => (
							<button
								key={f.ordinal}
								type="button"
								title={f.recommendation}
								onClick={() => nav.go({ file: path, line: f.line, side: "" })}
							>
								{f.line ? `L${f.line}${f.end && f.end !== f.line ? "–" + f.end : ""}` : "Source"}
								{f.previousLine && " ← L" + f.previousLine}
								{f.reason && " · " + f.reason}
								{f.weight && f.weight > 1 ? " × " + f.weight : ""}
							</button>
						))}
					</div>
				) : null;
			})}
			{notes.length > 0 && (
				<details>
					<summary>Recommendations</summary>
					{notes.map((n) => (
						<p key={n}>{n}</p>
					))}
				</details>
			)}
			<Pager nav={nav} limit={limit} total={row.count} field="findingOffset" />
		</div>
	);
}

function FileFilter({ nav }: { nav: Navigation }) {
	const query = nav.params.get("search") ?? "";
	const [draft, setDraft] = useState(query);
	useEffect(() => setDraft(query), [query]);
	return (
		<form
			onSubmit={(e) => {
				e.preventDefault();
				nav.go({ search: draft.trim() });
			}}
		>
			<input
				type="search"
				aria-label="Search files or findings"
				placeholder="File path or finding type"
				maxLength={200}
				value={draft}
				onChange={(e) => {
					setDraft(e.target.value);
					if (!e.target.value && query) nav.go({ search: "" });
				}}
			/>
			<button type="submit">Search</button>
		</form>
	);
}

export function Changes({ data, nav }: { data: ChangesData; nav: Navigation }) {
	const { filePage: page, totals, patch, baseline, current, reason } = data;
	const comparable = !!baseline && !reason;
	const known = comparable && totals.comparable.found > 0;
	const sort = nav.params.get("sort") ?? "count";
	const asc = nav.params.get("direction") === "asc";
	const columns = [
		["path", "File"],
		["count", "Findings"],
		["lost", "Lost"],
	] as const;
	return (
		<>
			<div className="dq-tools dq-comparison">
				<code>
					{baseline?.revision.slice(0, 10) ?? "No baseline"} → {current.revision.slice(0, 10)}
				</code>
				{!reason && (
					<span
						className="dq-tag"
						data-status={
							!known || totals.state === "incomparable"
								? "unavailable"
								: totals.state === "regression"
									? "failed"
									: totals.state === "improvement"
										? "passed"
										: undefined
						}
					>
						{known ? totals.state : "No comparable units"}
					</span>
				)}
				{comparable && !!totals.unresolved && <span data-status="unavailable">{totals.unresolved} unresolved</span>}
			</div>
			<div className="dq-metrics dq-summary">
				<div>
					<span>Patch coverage</span>
					<strong>{percent(patch?.percent)}</strong>
					<small>{patch?.status ?? "Unavailable"}</small>
				</div>
				<div>
					<span>Regressions</span>
					<strong data-status={known && totals.lost ? "failed" : undefined}>{known ? totals.lost : "—"}</strong>
					<small>Previously covered units</small>
				</div>
				<div>
					<span>Recovered</span>
					<strong data-status={known && totals.recovered ? "passed" : undefined}>
						{known ? totals.recovered : "—"}
					</strong>
					<small>Previously missed units</small>
				</div>
				<div>
					<span>Measurement changes</span>
					<strong data-status={comparable && totals.measurementChanges ? "unavailable" : undefined}>
						{comparable ? totals.measurementChanges : "—"}
					</strong>
					<small>{comparable ? totals.comparable.found + " comparable units" : "Comparison unavailable"}</small>
				</div>
			</div>
			<div className="dq-tools">
				<strong>{page?.total ?? 0} files</strong>
				<FileFilter nav={nav} />
			</div>
			{!page?.rows.length ? (
				<p className="dq-note">
					{nav.params.has("search") ? "No matching files." : "No findings or file changes on this page."}
				</p>
			) : (
				<div className="dq-scroll" aria-busy={nav.busy}>
					<table className="dq-changes">
						<thead>
							<tr>
								{columns.map(([key, name]) => (
									<th key={key} aria-sort={sort === key ? (asc ? "ascending" : "descending") : undefined}>
										<button
											type="button"
											onClick={() =>
												nav.go({
													sort: key,
													direction: sort === key ? (asc ? "desc" : "asc") : key === "path" ? "asc" : "desc",
												})
											}
										>
											{name}
											{sort === key && (asc ? " ↑" : " ↓")}
										</button>
									</th>
								))}
								<th>Details</th>
								<th>Source</th>
							</tr>
						</thead>
						<tbody>
							{page.rows.map((row) => {
								const { path, change } = row;
								const open = !!row.details;
								return (
									<Fragment key={path}>
										<tr>
											<td>
												<button
													type="button"
													aria-expanded={open}
													onClick={() =>
														nav.go({
															path: open ? "" : path,
															offset: nav.params.get("offset") ?? "",
															findingOffset: "",
														})
													}
												>
													{open ? "▾" : "▸"} <bdi>{path}</bdi>
												</button>
											</td>
											<td data-label="Findings">{row.count}</td>
											<td data-label="Lost" data-status={known && row.lost ? "failed" : undefined}>
												{known && row.comparable ? row.lost : "—"}
											</td>
											<td>
												<div className="dq-kinds">
													{change && (
														<span className="dq-tag">
															{{ A: "Added", M: "Modified", D: "Deleted", R: "Renamed" }[change.type] ?? change.type}
														</span>
													)}
													{row.kinds.map((k) => (
														<span key={k} className="dq-tag" data-status={k === "lost" ? "failed" : undefined}>
															{k.replaceAll("-", " ")}
														</span>
													))}
												</div>
											</td>
											<td>
												<button
													type="button"
													aria-label={"Inspect " + path}
													onClick={() =>
														nav.go({
															file: path,
															side: change?.type === "D" ? "base" : "",
															line: Math.max(
																1,
																(change?.type === "D" ? change.hunks[0]?.old : change?.hunks[0]?.start) ?? 1,
															),
														})
													}
												>
													Inspect
												</button>
											</td>
										</tr>
										{open && (
											<tr>
												<td colSpan={5}>
													<FileDetails row={row} nav={nav} limit={data.limit} />
												</td>
											</tr>
										)}
									</Fragment>
								);
							})}
						</tbody>
					</table>
				</div>
			)}
			<Pager nav={nav} total={page?.total ?? 0} limit={data.limit} />
		</>
	);
}
