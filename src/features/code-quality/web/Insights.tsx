import { useBrowserAccess } from "../../../shared/web/contexts/BrowserAccessContext";
import { taskPageHref } from "../../tasks/web/lib/task-links";
import { projectPageBase } from "../../workspaces/web/lib/workspace";
import { type Navigation, Pager, Picker, percent, Search, Trend, type View } from "./controls";
export function Tests({ data, nav }: { data: View<"tests">; nav: Navigation }) {
	const { projectId } = useBrowserAccess();
	const t = data.tests;
	if (!t) return <p>No recorded runs. Use a trusted test command with --persist.</p>;
	const { run: r, detail: d } = t;
	return (
		<>
			<details className="dq-proof">
				<summary>
					<span>Evidence</span>
					<time dateTime={r.at}>{new Date(r.at).toLocaleString()}</time>
					{r.dirty && (
						<span className="dq-tag" data-status="unavailable">
							Working tree snapshot
						</span>
					)}
					{!r.complete && (
						<span className="dq-tag" data-status="unavailable">
							Incomplete execution
						</span>
					)}
					{!r.evidence && (
						<span className="dq-tag" data-status="unavailable">
							No verified evidence
						</span>
					)}
				</summary>
				<dl>
					{r.task && (
						<>
							<dt>Task</dt>
							<dd>
								<a href={taskPageHref({ id: r.task, title: "" }, projectId)}>{r.task}</a>
							</dd>
						</>
					)}
					{r.specification && (
						<>
							<dt>Specification</dt>
							<dd>
								<a
									href={
										(projectId ? projectPageBase(projectId) : "") +
										"/api/specifications/" +
										encodeURIComponent(r.specification)
									}
								>
									{r.specification}
								</a>
							</dd>
						</>
					)}
					{r.evidence && (
						<>
							<dt>Evidence ID</dt>
							<dd>
								<code>{r.evidence}</code>
							</dd>
						</>
					)}
					<dt>Digest</dt>
					<dd>
						<code>{r.digest}</code>
					</dd>
					<dt>Package</dt>
					<dd>{r.packageRoot}</dd>
				</dl>
			</details>
			<div className="dq-metrics">
				{Object.entries({ total: r.total, ...r.counts }).map(([key, n]) => (
					<div key={key} data-status={n ? key : undefined}>
						<span>{key}</span>
						<strong>{n}</strong>
					</div>
				))}
			</div>
			<div className="dq-graphs">
				<Trend
					points={t.trend.map((p) => ({
						...p,
						percent: p.environment === r.environment && p.selection === r.selection ? p.passRate : null,
					}))}
					field="run"
					nav={nav}
				/>
				<div>
					<h3>Runs by environment</h3>
					{t.breakdown.map((b) => (
						<p key={b.key}>
							{b.key} · {b.runs}
						</p>
					))}
					<p>
						Pass rate {percent(r.passRate)} · {t.trend.length} recent runs
					</p>
				</div>
			</div>
			{!r.individual ? (
				<p className="dq-note">Only aggregate results are available for this run.</p>
			) : (
				<>
					{r.truncated && <p>Case list incomplete</p>}
					<div className="dq-tools">
						<Picker nav={nav} field="suite" label="Suite" values={t.suites.map((s) => String(s[0]))} />
						<Picker
							nav={nav}
							field="state"
							label="Outcome"
							values={["passed", "failed", "skipped", "todo", "flaky", "recurring", "regression"]}
						/>
						<Picker nav={nav} field="sort" label="Rank" empty="Slowest" values={["name", "failures"]} />
						<Search nav={nav} placeholder="Search tests" />
					</div>
					{d && (
						<section className="dq-inset">
							<button type="button" onClick={() => nav.go({ case: "" })}>
								Close case
							</button>
							<h3>{d.name}</h3>
							{d.suite} · {d.outcome} · {d.retries} reported retries · {d.failures} comparable failures
							<p>
								{d.duplicate
									? "Duplicate name, automatic attribution disabled"
									: d.flaky
										? "Flaky on the same clean revision"
										: d.comparable < 3
											? "Insufficient comparable observations for flakiness"
											: "No confirmed flakiness"}
							</p>
							{d.attempts.map((a, i) => (
								<p key={d.id + String(i)}>
									Recorded attempt {i + 1} · {a.outcome} · {a.ms ?? "—"} ms
								</p>
							))}
							<div className="dq-history">
								{d.history?.map((p) => (
									<button type="button" key={p.id} onClick={() => nav.go({ run: p.id })}>
										{p.revision.slice(0, 8)} · {p.outcome} · {p.ms ?? "—"} ms
									</button>
								))}
							</div>
						</section>
					)}
					{!t.total ? (
						<p className="dq-note">No matching tests.</p>
					) : (
						<div className="dq-scroll">
							<table>
								<thead>
									<tr>
										<th>Test case</th>
										<th>Suite</th>
										<th>Outcome</th>
										<th>Duration</th>
										<th>Failures</th>
									</tr>
								</thead>
								<tbody>
									{t.rows.map((c) => (
										<tr key={c.id}>
											<td>
												<button type="button" onClick={() => nav.go({ case: c.id })}>
													{c.name}
												</button>
											</td>
											<td>{c.suite}</td>
											<td data-status={c.outcome}>
												{c.outcome} {c.flaky && " · flaky"} {c.regression && " · regression"}
											</td>
											<td>{c.ms ?? "—"} ms</td>
											<td>{c.failures}</td>
										</tr>
									))}
								</tbody>
							</table>
						</div>
					)}
					<Pager nav={nav} total={t.total} limit={data.limit} />
				</>
			)}
		</>
	);
}
export function Details({
	data,
	nav,
}: {
	data: View<"changes" | "configuration" | "providers" | "gates">;
	nav: Navigation;
}) {
	if (data.view === "changes")
		return (
			<>
				<h2>Revision changes</h2>
				<p>
					{data.baseline?.revision.slice(0, 10) ?? "No comparable baseline"} → {data.current.revision.slice(0, 10)} ·
					Patch {percent(data.patch?.percent)} · {data.patch?.status ?? "unavailable"} · {data.totals.lost} lost ·{" "}
					{data.totals.recovered} recovered · {data.totals.measurementChanges} scope changes
				</p>
				{data.changes?.map((c) => (
					<div className="dq-tools dq-finding" key={c.path}>
						<code>
							{c.type} {c.from !== c.path && c.from + " → "}
							{c.path}
						</code>
						<button
							type="button"
							onClick={() =>
								nav.go({ file: c.path, line: Math.max(1, c.hunks[0]?.start ?? 1), side: c.type === "D" ? "base" : "" })
							}
						>
							Inspect
						</button>
						{c.hunks.slice(0, 3).map((h) => (
							<span key={h.start}>
								+{h.count} −{h.removed}
							</span>
						))}
					</div>
				))}
				<h3>Regressions and gaps · {data.count}</h3>
				{!data.count && (
					<p className="dq-note">
						{data.reason ? "A valid comparison is needed to assess losses." : "No findings for this selection."}
					</p>
				)}
				{data.findings.map((f) => (
					<div key={JSON.stringify(f)} className="dq-tools dq-finding">
						<button type="button" onClick={() => nav.go({ file: f.path, line: f.line })}>
							{f.path} {f.line}
						</button>
						<b>{f.kind}</b>
						{f.recommendation}
					</div>
				))}
				<Pager nav={nav} limit={data.limit} total={Math.max(data.count, data.changesCount ?? 0)} />
				<details>
					<summary>Snapshot history</summary>
					<div className="dq-history">
						{data.history.map((h) => (
							<button
								type="button"
								key={h.id}
								aria-pressed={data.current.snapshot === h.id}
								onClick={() => nav.go({ snapshot: h.id })}
							>
								<code>{h.revision?.slice(0, 10) ?? "—"}</code>
								<time dateTime={h.created}>{new Date(h.created).toLocaleString()}</time>
								<span className="dq-tag">{h.status}</span>
							</button>
						))}
					</div>
				</details>
			</>
		);
	if (data.view === "providers")
		return (
			<>
				<h2>Toolchains</h2>
				<p>Passive discovery only. A detected tool or a past run does not certify this platform.</p>
				<div className="dq-scroll">
					<table>
						<thead>
							<tr>
								<th>Provider</th>
								<th>Availability</th>
								<th>Pin / observed version</th>
								<th>Capabilities</th>
								<th>Prerequisites</th>
								<th>Last observation</th>
							</tr>
						</thead>
						<tbody>
							{data.providers.map((p) => (
								<tr key={p.id}>
									<td>{p.id}</td>
									<td data-status={p.available ? "passed" : "unavailable"}>
										{p.available ? "Detected" : "Unavailable"}
									</td>
									<td>
										{p.pin} / {p.observed ?? "—"}
									</td>
									<td>{p.capabilities.join(", ")}</td>
									<td>{p.requirements}</td>
									<td>{p.last ?? "Not qualified"}</td>
								</tr>
							))}
						</tbody>
					</table>
				</div>
			</>
		);
	return (
		<>
			<div className="dq-tools">
				<Picker
					nav={nav}
					label="Policy profile"
					field="policy"
					values={data.policies.profiles}
					empty={nav.params.has("policy") ? "Default" : (data.policies.profile ?? "Default")}
				/>
				<strong>{data.policies.name ?? "Repository rules"}</strong>
			</div>
			{data.view === "gates" ? (
				<>
					<h2>
						Historical coverage verdict · <span data-status={data.assessment.verdict}>{data.assessment.verdict}</span>
					</h2>
					<p>
						Historical snapshot under selected policy · not a fresh verification
						{data.assessment.limitations.length > 0 && " · " + data.assessment.limitations.join(", ")}
					</p>
					{data.assessment.total === 0 ? (
						<p className="dq-note">No coverage conditions configured for this profile.</p>
					) : (
						<div className="dq-scroll">
							<table>
								<thead>
									<tr>
										<th>Gate</th>
										<th>Observed</th>
										<th>Threshold</th>
										<th>Severity</th>
										<th>Decision</th>
										<th>Evidence</th>
									</tr>
								</thead>
								<tbody>
									{data.assessment.conditions.map((c) => (
										<tr key={c.id + c.scope + c.kind}>
											<td>
												{c.origin} · {c.scope} · {c.metric} · {c.kind}
											</td>
											<td>{c.observed ?? "—"}</td>
											<td>{c.threshold}</td>
											<td>{c.severity}</td>
											<td>
												{c.state} · {c.reason}
											</td>
											<td>
												<code>{c.evidence}</code>
											</td>
										</tr>
									))}
								</tbody>
							</table>
						</div>
					)}
					<Pager nav={nav} total={data.assessment.total} limit={data.limit} />
				</>
			) : (
				<>
					<h2>Effective configuration</h2>
					<p>Repository · devkit/quality.json · coverage gates inherit repository defaults.</p>
					{Object.entries({
						"Effective rules": data.policies.rules,
						"Effective gates": data.policies.gates,
						...data.policy,
					}).map(([key, value]) => (
						<details key={key} open={key === "Effective gates" || key === "Effective rules"}>
							<summary>{key.charAt(0).toUpperCase() + key.slice(1)}</summary>
							{value && typeof value === "object" && !Object.keys(value).length ? (
								<p>No entries configured.</p>
							) : (
								<pre>{JSON.stringify(value, null, 2)}</pre>
							)}
						</details>
					))}
				</>
			)}
		</>
	);
}
