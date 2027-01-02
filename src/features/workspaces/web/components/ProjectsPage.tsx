import { useEffect, useState } from "react";
import BrowserFrame from "../../../../app/web/components/BrowserFrame";
import SideNavigation from "../../../../app/web/components/SideNavigation";
import { Button, ButtonAnchor, INPUT_FIELD, PlusIcon } from "../../../../shared/web/components/ui";
import { useI18n } from "../../../../shared/web/contexts/I18nContext";
import { browserSession } from "../../../../shared/web/lib/browser-session";
import { browserSnapshot, projectSnapshot } from "../../../export/web/lib/browser-snapshot";
import { groupCandidates, moveTargets } from "../../domain/subproject-tree";
import { useWorkspace } from "../contexts/WorkspaceContext";
import { type Management, managementRequest, type Operation, type Project, projectLabels } from "../lib/management";
import { projectPageBase, publishedBase } from "../lib/workspace";
import WorkspaceSetup from "./WorkspaceSetup";

export function PublishedProjects() {
	const { t, locale } = useI18n();
	const l = projectLabels(locale);
	const [query, setQuery] = useState("");
	const workspace = useWorkspace();
	if (!browserSnapshot) return null;
	const projects = workspace?.projectsWithRoot ?? [{ id: ".", name: browserSnapshot.config.projectName }];
	const rows = projects.filter(({ id, name }) => `${id} ${name}`.toLowerCase().includes(query.trim().toLowerCase()));
	return (
		<div className="mx-auto max-w-6xl space-y-5 text-sm text-ink p-4 sm:p-7 lg:p-9">
			<header className="flex flex-wrap items-center justify-between gap-3">
				<h1 className="text-2xl font-semibold tracking-tight">{t("nav.projects")}</h1>
				{browserSnapshot.revision && <code className="break-all text-xs text-ink-2">{browserSnapshot.revision}</code>}
			</header>
			{projects.length > 1 && (
				<input
					type="search"
					className={INPUT_FIELD}
					aria-label={l.search}
					placeholder={l.search}
					value={query}
					onChange={(event) => setQuery(event.target.value)}
				/>
			)}
			<ul className="divide-y divide-line rounded-panel border border-line">
				{rows.map(({ id, name }) => {
					const data = projectSnapshot(browserSnapshot, id);
					if (!data) return null;
					const parent = workspace?.projects.find((item) => item.id === id)?.parentId;
					const base = publishedBase(id);
					const counts = [
						["tasks", t("nav.tasks"), data.tasks],
						["drafts", t("nav.drafts"), data.drafts],
						["documentation", t("nav.docs"), data.docs],
						["decisions", t("nav.decisions"), data.decisions],
						["milestones", t("nav.milestones"), data.milestones],
					] as const;
					return (
						<li key={id} className="flex flex-wrap items-center justify-between gap-4 p-4">
							<div className="min-w-0 flex-1 basis-72">
								<h2 className="break-all font-semibold">
									{id !== "." && (
										<span className="text-ink-2">{projects.find((p) => p.id === (parent ?? "."))?.name} / </span>
									)}
									{name} <code className="text-xs text-ink-3">{id}</code>
								</h2>
								<div className="mt-2 flex flex-wrap gap-3 text-xs text-ink-2">
									{counts.map(
										([path, label, records]) =>
											records && (
												<a className="focus-ring hover:underline" key={path} href={base + "/" + path}>
													{label} · {records.length}
												</a>
											),
									)}
								</div>
							</div>
							<ButtonAnchor size="sm" href={base + "/"} aria-label={l.view + " " + name}>
								{l.view}
							</ButtonAnchor>
						</li>
					);
				})}
			</ul>
			{!rows.length && <p role="status">{l.noMatch}</p>}
		</div>
	);
}

interface ProjectActions {
	state: Management;
	manage: (op: Operation) => void;
}
function ProjectRow({
	state,
	manage,
	project,
	status,
	detached,
}: ProjectActions & {
	project: Project;
	status: "unavailable" | "detached" | "offline" | "online";
	detached: boolean;
}) {
	const { t, locale } = useI18n();
	const l = projectLabels(locale);
	const base = state.workspace ? projectPageBase(project.id) : "";

	return (
		<li className="flex flex-wrap items-center justify-between gap-4 p-4">
			<div className="min-w-0 flex-1 basis-72">
				<div className="flex flex-wrap items-center gap-2">
					<h2 className="break-all font-semibold">
						{project.ancestors?.map((a) => a.name + " / ")}
						{project.name || project.id}
					</h2>
					{project.kind && <span className="text-xs text-ink-2">{l.kinds[project.kind]}</span>}
					<span
						className={`rounded-full bg-paper px-2 py-0.5 text-xs ${project.error || project.sourceUnavailable ? "text-blocked" : "text-ink-2"}`}
					>
						{l[status]}
					</span>
				</div>
				<p className="mt-1 break-all font-mono text-xs text-ink-2">{project.sourceRoot ?? project.path}</p>
				<p className="mt-1 break-all text-xs text-ink-3">
					{state.external ? l.external : l.local}{" "}
					{state.workspace && (
						<>
							{" "}
							· <code>{project.id}</code>
						</>
					)}
				</p>
				{project.error && <p className="mt-2 break-words text-blocked">{project.error}</p>}
			</div>
			<fieldset aria-label={(project.name || project.id) + " " + project.id} className="flex min-w-0 flex-wrap gap-1.5">
				{detached ? (
					!project.error && (
						<Button size="sm" onClick={() => manage({ kind: "restore", project })}>
							{l.restore}
						</Button>
					)
				) : (
					<>
						{!project.error && (
							<>
								<ButtonAnchor size="sm" href={base || "/"}>
									{l.view}
								</ButtonAnchor>
								<ButtonAnchor size="sm" variant="quiet" href={base + "/settings"}>
									{t("nav.settings")}
								</ButtonAnchor>
							</>
						)}
						{state.external && !project.error && (
							<>
								{" "}
								<Button size="sm" variant="quiet" onClick={() => manage({ kind: "rename", project })}>
									{l.rename}
								</Button>
								{moveTargets([...state.members, ...state.detached], project).length > 0 && (
									<Button size="sm" variant="quiet" onClick={() => manage({ kind: "move", project })}>
										{l.move}
									</Button>
								)}
							</>
						)}
						{state.external && project.kind === "repository" && !project.error && (
							<>
								{state.canDiscover && (
									<Button size="sm" variant="quiet" onClick={() => manage({ kind: "relocate", project })}>
										{l.relocate}
									</Button>
								)}
								<Button size="sm" variant="quiet" onClick={() => manage({ kind: "detach", project })}>
									{l.detach}
								</Button>
							</>
						)}
					</>
				)}
			</fieldset>
		</li>
	);
}

function ProjectList({ state, manage }: ProjectActions) {
	const { locale } = useI18n();
	const l = projectLabels(locale);
	const [query, setQuery] = useState("");
	const [filter, setFilter] = useState("all");
	const workspace = useWorkspace();
	const members: Project[] = state.workspace
		? state.external
			? state.members
			: (workspace?.projects.map((p) => ({ ...p, name: p.projectName ?? p.name })) ?? state.members)
		: state.root && state.name
			? [{ id: ".", path: state.root, name: state.name }]
			: [];
	const detachedIds = new Set(state.detached.map((p) => p.id));
	const rows = [...members, ...state.detached].map((project) => {
		const status = project.error
			? "unavailable"
			: detachedIds.has(project.id)
				? "detached"
				: project.sourceUnavailable
					? "offline"
					: "online";
		return { project, status } as const;
	});
	if (!rows.length)
		return (
			<div className="rounded-panel border border-dashed border-line bg-surface px-5 py-12 text-center">
				<h2 className="font-medium">{state.workspace ? l.blank : state.root ? l.unconfigured : l.none}</h2>
				{state.root && !state.workspace && (
					<Button variant="primary" className="mt-4" onClick={() => manage({ kind: "initialize" })}>
						{l.initialize}
					</Button>
				)}
			</div>
		);
	const filtered = rows.filter(
		({ project, status }) =>
			(filter === "all" || filter === status) &&
			[
				project.id,
				project.name,
				project.treePath,
				project.ancestors?.map((a) => a.name).join(" "),
				project.sourceRoot,
				project.path,
			]
				.join(" ")
				.toLowerCase()
				.includes(query.trim().toLowerCase()),
	);
	return (
		<>
			<div className="flex flex-col gap-2 sm:flex-row">
				<input
					type="search"
					className={INPUT_FIELD}
					aria-label={l.search}
					placeholder={l.search}
					value={query}
					onChange={(event) => setQuery(event.target.value)}
				/>
				<div className="sm:w-56 sm:shrink-0">
					<select
						className={INPUT_FIELD}
						aria-label={l.all}
						value={filter}
						onChange={(event) => setFilter(event.target.value)}
					>
						{(["all", "online", "offline", "unavailable", "detached"] as const).map((key) => (
							<option key={key} value={key}>
								{l[key]} ({key === "all" ? rows.length : rows.filter((row) => row.status === key).length})
							</option>
						))}
					</select>
				</div>
			</div>
			<ul className="divide-y divide-line rounded-panel border border-line">
				{filtered.map(({ project, status }) => {
					return (
						<ProjectRow
							key={project.id}
							state={state}
							manage={manage}
							project={project}
							status={status}
							detached={detachedIds.has(project.id)}
						/>
					);
				})}
			</ul>
			{!filtered.length && (
				<p role="status" className="text-ink-2">
					{l.noMatch}
				</p>
			)}
		</>
	);
}

/** Workspaces and unconfigured folders do not have a single project's Layout. */
export default function ProjectsPage() {
	const workspace = useWorkspace();
	return (
		<BrowserFrame navigation={(drawer) => <SideNavigation {...drawer} projectsOnly={!workspace} />}>
			<main className="flex-1 overflow-y-auto">
				<ProjectsPanel />
			</main>
		</BrowserFrame>
	);
}

export function ProjectsPanel() {
	const { locale, t } = useI18n();
	const l = projectLabels(locale);
	const [state, setState] = useState<Management>();
	const [operation, manage] = useState<Operation>();
	const [error, setError] = useState("");
	useEffect(() => {
		if (!browserSession.manage) return;
		const abort = new AbortController();
		managementRequest<Management>(undefined, abort.signal).then(setState, (err) => {
			if (!abort.signal.aborted) setError(String(err));
		});
		return () => abort.abort();
	}, []);
	const [opening, setOpening] = useState(false);
	async function openLast() {
		const last = state?.last;
		if (!last || opening) return;
		setOpening(true);
		try {
			await managementRequest({
				mode: last.folder ? "open" : "checkout",
				folder: last.folder ?? "",
				projects: last.folder ? [] : [{ source: last.root }],
				name: "",
				consent: true,
			});
			window.location.assign("/?reopened");
		} catch (err) {
			setError(String(err));
			setOpening(false);
		}
	}
	const problem = !browserSession.manage ? l.localOnly : error || state?.problem;
	return (
		<div className="mx-auto max-w-6xl space-y-5 text-sm text-ink p-4 sm:p-7 lg:p-9">
			<header className="flex flex-wrap items-center justify-between gap-3">
				<h1 className="text-2xl font-semibold tracking-tight">{t("nav.projects")}</h1>
				{state && (
					<div className="flex flex-wrap gap-2">
						{state.last && (
							<Button disabled={opening} onClick={openLast}>
								{t("init.openLast")} · {state.last.root}
							</Button>
						)}
						{state.canDiscover && <Button onClick={() => manage({ kind: "checkout" })}>{l.checkout}</Button>}
						{state.canCreate && (
							<Button
								variant={state.external ? "secondary" : "primary"}
								leadingIcon={<PlusIcon />}
								onClick={() => manage({ kind: "create" })}
							>
								{l.create}
							</Button>
						)}
					</div>
				)}
			</header>
			{!state && !problem && <p role="status">{l.loading}</p>}
			{state && (
				<section className="space-y-3 rounded-panel border border-line bg-surface p-4">
					<div className="flex flex-wrap items-center justify-between gap-3">
						{state.workspaces.length ? (
							<label className="min-w-0 flex-1 basis-56 text-xs font-medium text-ink-2">
								{l.workspace}
								<select
									className={INPUT_FIELD + " mt-1 max-w-md block"}
									value={state.folder}
									onChange={(event) => manage({ kind: "open", folder: event.target.value })}
								>
									<option value="" disabled>
										{l.select}
									</option>
									{state.workspaces.map((folder) => (
										<option key={folder} value={folder}>
											{folder === state.folder && state.name && state.name !== folder ? state.name + " · " : ""}
											{folder === "." ? state.storage : folder}
										</option>
									))}
								</select>
							</label>
						) : (
							<h2 className="break-all font-semibold">{state.name || l.workspace}</h2>
						)}
						{state.external && !problem && (
							<div className="flex flex-wrap gap-2">
								{(["project", "organization"] as const).map(
									(kind) =>
										groupCandidates(state.members, kind).length > 0 && (
											<Button key={kind} onClick={() => manage({ kind })}>
												{l[kind]}
											</Button>
										),
								)}
								{state.canDiscover && (
									<>
										<Button onClick={() => manage({ kind: "import" })}>{l.import}</Button>
										<Button variant="primary" leadingIcon={<PlusIcon />} onClick={() => manage({ kind: "register" })}>
											{l.register}
										</Button>
									</>
								)}
							</div>
						)}
					</div>
					<div className="space-y-1 break-all text-xs text-ink-2">
						<p>
							{l.storage} · <code>{state.root ?? state.storage}</code>
						</p>
						{state.sources !== (state.root ?? state.storage) && (
							<p>
								{l.sources} · <code>{state.sources}</code>
							</p>
						)}
					</div>
				</section>
			)}
			{problem ? (
				<section role="alert" className="space-y-2 break-words rounded-control border border-blocked p-4">
					<h2 className="font-semibold">{state?.problem ? l.invalid : l.failed}</h2>
					<p>{problem}</p>
					{state?.problem && <p>{l.repair}</p>}
					<Button onClick={() => window.location.reload()}>{t("common.retry")}</Button>
				</section>
			) : (
				state && <ProjectList state={state} manage={manage} />
			)}
			{state && !state.canCreate && <p className="text-xs text-ink-3">{l.grant}</p>}
			{operation && state && <WorkspaceSetup operation={operation} state={state} onClose={() => manage(undefined)} />}
		</div>
	);
}
