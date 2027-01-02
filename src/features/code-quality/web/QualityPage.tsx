import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { IconButton } from "../../../shared/web/components/ui/IconButton";
import { ActivityIcon, CloseIcon, ListIcon, ShapesIcon } from "../../../shared/web/components/ui/icons";
import { SegmentedControl } from "../../../shared/web/components/ui/SegmentedControl";
import { sessionFetch } from "../../../shared/web/lib/browser-session";
import { FilterButton } from "../../tasks/web/components/TaskToolbar";
import { projectPageBase } from "../../workspaces/web/lib/workspace";
import type { Dashboard } from "../services/dashboard";
import { Coverage, Source } from "./Coverage";
import { type Navigation, Pager, Picker } from "./controls";
import { Details, Tests } from "./Insights";

const modes = [
	{ value: "tree", label: "Overview", icon: <ActivityIcon /> },
	{ value: "profile", label: "Profiles", icon: <ListIcon /> },
	{ value: "component", label: "Components", icon: <ShapesIcon /> },
];
const tabs = {
	coverage: "Coverage",
	tests: "Tests",
	changes: "Changes",
	gates: "Quality Gates",
	providers: "Providers",
	configuration: "Configuration",
};
export default function QualityPage({ projectId }: { projectId?: string }) {
	const [expanded, expand] = useState(false);
	const [params, setParams] = useSearchParams();
	const filters = new URLSearchParams(params);
	filters.delete("task");
	filters.delete("chart");
	const url = (projectId ? projectPageBase(projectId) : "") + "/api/quality?" + filters;
	// Presentation changes keep the explorer mounted while the same snapshot scope reloads.
	const context = new URLSearchParams(filters);
	for (const k of ["search", "offset", "snapshot", "group", "sort", "direction", "state", "module", "component"])
		context.delete(k);
	const scope = (projectId ?? "") + "?" + context;
	const view = params.get("view") ?? "coverage";
	const requestedSnapshot = filters.get("snapshot");
	const [loaded, set] = useState<{
		projectId?: string;
		view: string;
		scope: string;
		url: string;
		requestedSnapshot: string | null;
		data?: Dashboard;
	}>();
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
				if (!signal.aborted) set({ projectId, view, scope, url, requestedSnapshot, data });
			} catch {
				if (!signal.aborted) set({ projectId, view, scope, url, requestedSnapshot });
			}
		};
		void get();
		return () => c.abort();
	}, [url, retry, scope, projectId, view, requestedSnapshot]);
	const updating = loaded?.url !== url;
	const waiting =
		updating &&
		loaded?.scope === scope &&
		loaded.data?.view === "coverage" &&
		(requestedSnapshot === loaded.data.current.snapshot || requestedSnapshot === loaded.requestedSnapshot);
	const data = updating && !waiting ? undefined : loaded?.data;
	const nav: Navigation = {
		busy: updating,
		params,
		go: (change, replace = false) => {
			const next = new URLSearchParams(params);
			if ("file" in change && change.file && loaded?.data && "current" in loaded.data)
				next.set("snapshot", loaded.data.current.snapshot);
			if ("case" in change && change.case && loaded?.data?.view === "tests" && loaded.data.tests)
				next.set("run", loaded.data.tests.run.id);
			if ("run" in change && !("case" in change)) next.delete("case");
			if ("snapshot" in change) {
				next.delete("side");
				if (change.snapshot === next.get("baseline")) next.delete("baseline");
				next.delete("file");
				next.delete("line");
			}
			if ("package" in change && view === "tests") {
				next.delete("run");
				next.delete("case");
				next.delete("historyOffset");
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
			if (next.toString() !== params.toString()) setParams(next, { replace });
		},
	};
	const { go } = nav;
	const group = params.get("group") ?? "tree";
	const count = [
		"branch",
		"revision",
		"profile",
		"provider",
		"package",
		...(view === "tests" ? ["run"] : view === "configuration" || view === "providers" ? [] : ["snapshot", "baseline"]),
	].filter((key) => filters.has(key)).length;
	// Keep only the picker choices mounted while the same project and tab load new results.
	const options = loaded && loaded.projectId === projectId && loaded.view === view ? loaded.data : undefined;
	const history =
		options?.history.map((h) => ({
			value: h.id,
			label:
				(h.revision?.slice(0, 8) ?? "—") +
				" · " +
				new Date(h.created).toLocaleString() +
				" · " +
				h.providers.join(", "),
		})) ?? [];
	const snapshot = options && "current" in options ? options.current.snapshot : undefined;
	return (
		<section aria-busy={updating} className="dq" aria-label="Code Quality">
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
									direction: "",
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
				<IconButton
					label={"Reload measurements"}
					onClick={() => {
						refresh(retry + 1);
					}}
				>
					<svg
						width="18"
						height="18"
						viewBox="0 0 24 24"
						fill="none"
						stroke="currentColor"
						strokeWidth="1.8"
						aria-hidden="true"
					>
						<path d="M20 10a8 8 0 1 0-1 7M20 4v6h-6" />
					</svg>
				</IconButton>
			</header>
			<div className="dq-bar">
				{view === "coverage" && !params.has("file") && (
					<SegmentedControl
						label="Coverage views"
						className="dq-modes"
						options={modes}
						value={group === "profile" || group === "component" ? group : "tree"}
						onChange={(value) => go({ group: value, module: "", component: "" })}
					/>
				)}
				<div className="dq-actions">
					{[...filters.keys()].some((k) => k !== "view") && (
						<IconButton label="Clear filters" onClick={() => setParams({ view })}>
							<CloseIcon />
						</IconButton>
					)}
					<FilterButton panelId="quality-filters" open={expanded} count={count} onToggle={() => expand(!expanded)} />
				</div>
			</div>
			<div id="quality-filters" hidden={!expanded}>
				{expanded && options && (
					<>
						<div className="dq-controls">
							{["branch", "revision", "profile", "provider", "package"].map((key) => (
								<Picker
									key={key}
									nav={nav}
									field={key}
									label={key === "branch" ? "Branch Context" : key}
									values={
										key === "branch"
											? options.choices.branches
											: key === "revision"
												? options.choices.revisions
												: key === "profile"
													? options.choices.profiles
													: key === "provider"
														? options.choices.providers
														: options.view === "coverage"
															? options.packages
															: options.choices.packages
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
						</div>
						{options.historyTotal > 40 && (
							<Pager nav={nav} total={options.historyTotal} limit={40} field="historyOffset" />
						)}
					</>
				)}
			</div>
			{updating && !waiting ? (
				<p role="status">Loading measurements…</p>
			) : !data ? (
				<div role="alert">
					<h2>Quality data unavailable</h2>Check the selected repository, quality.json and history references.{" "}
					<button type="button" onClick={() => refresh(retry + 1)}>
						Retry
					</button>
				</div>
			) : (
				<>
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
									<p>{data.current.snapshot}</p>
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
