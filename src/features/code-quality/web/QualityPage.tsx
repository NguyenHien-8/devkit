import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { sessionFetch } from "../../../shared/web/lib/browser-session";
import { projectPageBase } from "../../workspaces/web/lib/workspace";
import type { Dashboard } from "../services/dashboard";
import { Coverage, Source } from "./Coverage";
import { type Navigation, Pager, Picker } from "./controls";
import { Details, Tests } from "./Insights";

const tabs = {
	coverage: "Coverage",
	tests: "Tests",
	changes: "Changes",
	gates: "Quality gates",
	providers: "Providers",
	configuration: "Configuration",
};
export default function QualityPage({ projectId }: { projectId?: string }) {
	const [params, setParams] = useSearchParams();
	const filters = new URLSearchParams(params);
	filters.delete("task");
	const url = (projectId ? projectPageBase(projectId) : "") + "/api/quality?" + filters;
	const [loaded, set] = useState<{ url: string; data?: Dashboard }>();
	const [retry, refresh] = useState(0);
	useEffect(() => {
		const c = new AbortController();
		const signal = c.signal;
		const request = { signal, cache: retry ? ("reload" as const) : ("no-store" as const) };
		const get = async () => {
			try {
				const response = await sessionFetch(url, request);
				if (!response.ok) throw Error();
				const data: Dashboard = await response.json();
				if (data.schemaVersion !== 1) throw Error();
				if (!signal.aborted) set({ url, data });
			} catch {
				if (!signal.aborted) set({ url });
			}
		};
		void get();
		return () => c.abort();
	}, [url, retry]);
	const view = params.get("view") ?? "coverage";
	const updating = loaded?.url !== url;
	const data = updating ? undefined : loaded?.data;
	const nav: Navigation = {
		params,
		go: (change, replace = false) => {
			const next = new URLSearchParams(params);
			if ("run" in change && !("case" in change)) next.delete("case");
			if ("snapshot" in change) {
				next.delete("file");
				next.delete("line");
			}
			if (!Object.hasOwn(change, "offset")) next.delete("offset");
			if (
				["branch", "provider", "profile", "revision", "days"].some((k) => k in change) ||
				(change.historyOffset !== undefined && change.historyOffset !== "")
			)
				for (const k of ["snapshot", "run", "case", "file", "line", "side", "baseline"]) next.delete(k);
			for (const [key, value] of Object.entries(change))
				if (value === undefined || value === "") next.delete(key);
				else next.set(key, String(value));
			setParams(next, { replace });
		},
	};
	const { go } = nav;
	const history =
		data?.history.map((h) => ({
			value: h.id,
			label:
				(h.revision?.slice(0, 8) ?? "—") +
				" · " +
				new Date(h.created).toLocaleString() +
				" · " +
				h.providers.join(", "),
		})) ?? [];
	const snapshot = data && "current" in data ? data.current.snapshot : undefined;
	return (
		<section className="dq" aria-label="Code Quality">
			<header>
				<strong>Code Quality</strong>
				<nav aria-label="Quality views">
					{Object.entries(tabs).map(([k, v]) => (
						<button
							key={k}
							type="button"
							aria-current={view === k ? "page" : undefined}
							onClick={() =>
								go({
									view: k,
									path: "",
									group: "",
									sort: "",
									state: "",
									case: "",
									suite: "",
									file: "",
									search: "",
									module: "",
									component: "",
									line: "",
									side: "",
									historyOffset: "",
								})
							}
						>
							{v}
						</button>
					))}
				</nav>
				<button
					type="button"
					onClick={() => {
						set(undefined);
						refresh(retry + 1);
					}}
				>
					Refresh
				</button>
			</header>
			{updating ? (
				<p role="status">Loading measurements…</p>
			) : !data ? (
				<div role="alert">
					<h2>Quality data unavailable</h2>Check the selected repository, quality.json and history references.{" "}
					<button type="button" onClick={() => setParams({})}>
						Reset filters
					</button>
				</div>
			) : (
				<>
					<div className="dq-controls">
						{["branch", "revision", "profile", "provider", "package"].map((key) => (
							<Picker
								key={key}
								nav={nav}
								field={key}
								label={key === "branch" ? "Branch context" : key}
								values={
									key === "branch"
										? data.choices.branches
										: key === "revision"
											? data.choices.revisions
											: key === "profile"
												? data.choices.profiles
												: key === "provider"
													? data.choices.providers
													: data.view === "coverage"
														? data.packages
														: data.choices.packages
								}
							/>
						))}
						{view === "tests" ? (
							<Picker nav={nav} field="run" label="Test run" values={history} empty="Latest" />
						) : (
							view !== "configuration" &&
							view !== "providers" && (
								<>
									<Picker nav={nav} field="snapshot" label="Snapshot" values={history} empty="Latest" />
									<Picker
										nav={nav}
										field="baseline"
										label="Baseline"
										values={history.filter((h) => h.value !== snapshot)}
										empty={view === "coverage" ? "None" : "Automatic"}
									/>
								</>
							)
						)}
						<button type="button" onClick={() => setParams({ view })}>
							Reset
						</button>
					</div>
					{data.historyTotal > 40 && <Pager nav={nav} total={data.historyTotal} limit={40} field="historyOffset" />}
					{"current" in data && (
						<div className="dq-meta">
							<code title={data.current.revision}>{data.current.revision.slice(0, 10)}</code>
							<span>{data.current.providers.map((p) => p.provider + " " + p.version).join(", ")}</span>
							<span>
								{data.current.status} · {data.current.trust}
							</span>
							{data.dirty && <b>Working tree snapshot</b>}
							{data.reason && <b>Comparison unavailable · {data.reason}</b>}
							{data.current.evidence && (
								<details>
									<summary>Evidence</summary>
									<code>{data.current.evidence}</code> · {data.current.limitations?.join(", ")}
								</details>
							)}
						</div>
					)}
					{data.view === "invalid" ? (
						<p role="alert">{data.diagnostic}</p>
					) : data.view === "empty" ? (
						<div className="dq-empty">
							<h2>No measurements in this selection</h2>
							<p>Choose another context or save a trusted test run from the CLI.</p>
							<code>devkit quality test --file path/to/file.test.ts --coverage --persist --allow-execution</code>
						</div>
					) : data.view === "coverage" ? (
						<Coverage data={data} nav={nav} />
					) : data.view === "source" ? (
						<Source data={data} nav={nav} />
					) : data.view === "tests" ? (
						<Tests data={data} nav={nav} />
					) : (
						<Details data={data} nav={nav} />
					)}
				</>
			)}
		</section>
	);
}
