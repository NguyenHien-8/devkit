import { memo, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { IconButton } from "../../../shared/web/components/ui/IconButton";
import { ActivityIcon, ListIcon, ShapesIcon } from "../../../shared/web/components/ui/icons";
import { SegmentedControl } from "../../../shared/web/components/ui/SegmentedControl";
import { sessionFetch } from "../../../shared/web/lib/browser-session";
import { FilterButton } from "../../tasks/web/components/TaskToolbar";
import { projectPageBase } from "../../workspaces/web/lib/workspace";
import type { Dashboard } from "../services/dashboard";
import { Coverage, Source } from "./Coverage";
import { type Navigation, Pager, PeriodPicker, Picker } from "./controls";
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
function Reference({ id }: { id: string }) {
	const [message, setMessage] = useState("Copy");
	return (
		<div className="dq-ref">
			<code>{id}</code>
			{navigator.clipboard && (
				<button
					type="button"
					onClick={async () => {
						try {
							await navigator.clipboard.writeText(id);
							setMessage("Copied");
						} catch {
							setMessage("Select ID manually");
						}
					}}
				>
					{message}
				</button>
			)}
		</div>
	);
}
function SnapshotEvidence({ data }: { data: Extract<Dashboard, { current: unknown }> }) {
	const { current, dirty, reason } = data;
	return (
		<details className="dq-proof">
			<summary>
				<span>Evidence</span>
				<code title={current.revision}>{current.revision.slice(0, 10)}</code>
				<span className="dq-tag">{current.status}</span>
				<span className="dq-tag" data-status={current.trust === "verified-run" ? "passed" : "unavailable"}>
					{current.trust.replaceAll("-", " ")}
				</span>
				{dirty && (
					<span className="dq-tag" data-status="unavailable">
						Working tree snapshot
					</span>
				)}
				{reason && <span data-status="unavailable">Comparison unavailable · {reason.replaceAll("-", " ")}</span>}
			</summary>
			<dl>
				<dt>Revision</dt>
				<dd>
					<code>{current.revision}</code>
				</dd>
				<dt>Providers</dt>
				<dd>{current.providers.map((p) => p.provider + " " + p.version).join(", ") || "—"}</dd>
				<dt>Snapshot</dt>
				<dd>
					<Reference key={current.snapshot} id={current.snapshot} />
				</dd>
				{data.baseline && (
					<>
						<dt>Baseline</dt>
						<dd>
							<Reference key={data.baseline.snapshot} id={data.baseline.snapshot} />
						</dd>
					</>
				)}
				<dt>Evidence ID</dt>
				<dd>
					{current.evidence ? <Reference key={current.evidence} id={current.evidence} /> : "No verified evidence"}
				</dd>
				{!!current.limitations?.length && (
					<>
						<dt>Limitations</dt>
						<dd>{current.limitations.join(", ")}</dd>
					</>
				)}
			</dl>
		</details>
	);
}
export default function QualityPage({ projectId }: { projectId?: string }) {
	const [expanded, expand] = useState(false);
	const [params, setParams] = useSearchParams();
	const filters = new URLSearchParams(params);
	filters.delete("task");
	filters.delete("chart");
	const view = params.get("view") ?? "coverage";
	if (view === "changes") {
		if (!params.has("file")) filters.set("group", "findings");
		else for (const key of ["offset", "findingOffset", "path", "search", "sort", "direction"]) filters.delete(key);
	}
	const url = (projectId ? projectPageBase(projectId) : "") + "/api/quality?" + filters;
	// Presentation changes keep the explorer mounted while the same snapshot scope reloads.
	const context = new URLSearchParams(filters);
	for (const k of ["search", "offset", "snapshot", "group", "sort", "direction", "state", "module", "component"])
		context.delete(k);
	if (view === "changes") {
		context.delete("path");
		context.delete("findingOffset");
	}
	const scope = (projectId ?? "") + "?" + context;
	const requestedSnapshot = filters.get("snapshot");
	const [loaded, set] = useState<{
		projectId?: string;
		view: string;
		scope: string;
		url: string;
		retry: number;
		requestedSnapshot: string | null;
		data?: Dashboard;
		failed?: boolean;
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
				if (!signal.aborted) set({ projectId, view, scope, url, retry, requestedSnapshot, data });
			} catch {
				if (!signal.aborted)
					set((previous) => ({
						projectId,
						view,
						scope,
						url,
						retry,
						requestedSnapshot,
						failed: true,
						data: previous?.url === url && previous.projectId === projectId ? previous.data : undefined,
					}));
			}
		};
		void get();
		return () => c.abort();
	}, [url, retry, scope, projectId, view, requestedSnapshot]);
	const changing = loaded?.url !== url;
	const updating = changing || loaded.retry !== retry;
	const waiting =
		changing &&
		loaded?.projectId === projectId &&
		loaded?.view === view &&
		loaded?.scope === scope &&
		(loaded.data?.view === "coverage" ||
			loaded.data?.view === "changes" ||
			loaded.data?.view === "tests" ||
			loaded.data?.view === "gates") &&
		(("current" in loaded.data && requestedSnapshot === loaded.data.current.snapshot) ||
			requestedSnapshot === loaded.requestedSnapshot);
	const data = changing && !waiting ? undefined : loaded?.data;
	const nav = useMemo<Navigation>(
		() => ({
			busy: waiting,
			params,
			go: (change, replace = false) => {
				const next = new URLSearchParams(params);
				if ("view" in change) expand(false);
				if ("file" in change && change.file && data && "current" in data) next.set("snapshot", data.current.snapshot);
				if ("case" in change && change.case && data?.view === "tests" && data.tests) next.set("run", data.tests.run.id);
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
				if (
					!Object.hasOwn(change, "offset") &&
					!(view === "changes" && ["file", "line", "side", "findingOffset"].some((k) => k in change))
				)
					next.delete("offset");
				if (
					view === "changes" &&
					[
						"offset",
						"view",
						"snapshot",
						"baseline",
						"branch",
						"profile",
						"provider",
						"revision",
						"days",
						"search",
						"sort",
						"historyOffset",
					].some((k) => k in change)
				) {
					next.delete("path");
					next.delete("findingOffset");
				}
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
		}),
		[params, setParams, data, waiting, view],
	);
	const { go } = nav;
	const group = params.get("group") ?? "tree";
	const providers = view === "providers";
	// Keep only the picker choices mounted while the same project and tab load new results.
	const options = loaded && loaded.projectId === projectId && loaded.view === view ? loaded.data : undefined;
	const hasTrend = options?.view === "coverage" || (options?.view === "tests" && options.tests);
	const choices = {
		branch: options?.choices.branches,
		revision: options?.choices.revisions,
		profile: options?.choices.profiles,
		provider: options?.choices.providers,
		...(view === "coverage" || view === "tests"
			? { package: options?.view === "coverage" ? options.packages : options?.choices.packages }
			: {}),
	};
	const count = [
		...Object.keys(choices),
		...(providers ? ["days", "historyOffset"] : view === "tests" ? ["run"] : ["snapshot", "baseline"]),
	].filter((key) => filters.has(key)).length;
	const history =
		(expanded ? options : undefined)?.history.map((h) => ({
			value: h.id,
			label:
				(h.revision?.slice(0, 8) ?? "—") +
				" · " +
				new Date(h.created).toLocaleString() +
				" · " +
				h.providers.join(", "),
		})) ?? [];
	const snapshot = options && "current" in options ? options.current.snapshot : undefined;
	const overview = view === "coverage" && !params.has("file");
	const canFilter = view === "coverage" || view === "tests" || view === "changes" || view === "gates";
	const canReload = overview || view === "tests" || providers;
	const actions = (canFilter || canReload) && (
		<div className="dq-actions">
			{params.has("days") && !hasTrend && !providers && <PeriodPicker nav={nav} />}
			{canFilter && (
				<FilterButton panelId="quality-filters" open={expanded} count={count} onToggle={() => expand(!expanded)} />
			)}
			{canReload && (
				<IconButton
					label={providers ? "Reload toolchains" : "Reload measurements"}
					loading={updating}
					onClick={() => refresh(retry + 1)}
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
			)}
		</div>
	);
	const fields = (
		<>
			<div className="dq-controls">
				{providers && <PeriodPicker nav={nav} />}
				{Object.entries(choices).map(([key, values]) => (
					<Picker
						key={key}
						nav={nav}
						field={key}
						label={key === "branch" ? "Branch Context" : key}
						values={values ?? []}
					/>
				))}
				{view === "tests" ? (
					<Picker nav={nav} field="run" label="Test run" values={history} empty="Latest" />
				) : (
					!providers && (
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
			{options && options.historyTotal > 40 && (
				<Pager nav={nav} total={options.historyTotal} limit={40} field="historyOffset" />
			)}
		</>
	);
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
								(view !== k || params.has("file") || params.has("case")) &&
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
				{!overview && actions}
			</header>
			{overview && (
				<div className="dq-bar">
					<SegmentedControl
						label="Coverage views"
						className="dq-modes"
						options={modes}
						value={group === "profile" || group === "component" ? group : "tree"}
						onChange={(value) => go({ group: value, module: "", component: "" })}
					/>
					{actions}
				</div>
			)}
			{canFilter && (
				<div id="quality-filters" hidden={!expanded}>
					{expanded && (options || !updating) && fields}
				</div>
			)}
			{providers && (
				<div className="dq-tools dq-provider-bar">
					<h2>Toolchains</h2>
					{(params.has("package") || !!options?.choices.packages.length) && (
						<Picker nav={nav} field="package" label="Package" values={options?.choices.packages ?? []} />
					)}
					<button
						type="button"
						aria-expanded={expanded}
						aria-controls="dq-observations"
						onClick={() => expand(!expanded)}
					>
						Observation scope{count > 0 && ` (${count})`}
					</button>
				</div>
			)}
			{providers && (
				<div id="dq-observations" hidden={!expanded}>
					{expanded && fields}
				</div>
			)}
			{updating && data && (
				<span className="sr-only" role="status">
					Updating…
				</span>
			)}
			{!updating && data && loaded?.failed && (
				<p role="alert">
					Refresh failed. Showing previous results.{" "}
					<button type="button" onClick={() => refresh(retry + 1)}>
						Retry
					</button>
				</p>
			)}
			{updating && !data ? (
				<p role="status">Loading measurements…</p>
			) : !data ? (
				<div role="alert">
					<h2>Quality data unavailable</h2>Check the selected repository, quality.json and history references.{" "}
					<button type="button" onClick={() => refresh(retry + 1)}>
						Retry
					</button>
				</div>
			) : (
				<Results data={data} nav={nav} />
			)}
		</section>
	);
}

const Results = memo(function Results({ data, nav }: { data: Dashboard; nav: Navigation }) {
	return (
		<>
			{"current" in data && <SnapshotEvidence data={data} />}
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
	);
});
