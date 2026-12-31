import { type FormEvent, useEffect, useRef, useState } from "react";
import { Button, CloseIcon, IconButton, INPUT_FIELD } from "../../../../shared/web/components/ui";
import { useI18n } from "../../../../shared/web/contexts/I18nContext";
import { useOnChange } from "../../../../shared/web/hooks/useOnChange.ts";
import ProjectInitializationForm from "../../../settings/web/components/ProjectInitializationForm";
import { groupCandidates, moveTargets } from "../../domain/subproject-tree";
import { type Management, managementRequest, type Operation, projectLabels } from "../lib/management";

function RepositoryPicker({ sources }: { sources: string }) {
	const { locale, t } = useI18n();
	const l = projectLabels(locale);
	const [repositories, setRepositories] = useState<string[]>();
	const [error, setError] = useState("");
	const [attempt, setAttempt] = useState(0);
	useOnChange(attempt, () => {
		const abort = new AbortController();
		setError("");
		setRepositories(undefined);
		managementRequest<{ repositories: string[] }>(undefined, abort.signal, true).then(
			(result) => setRepositories(result.repositories),
			(err) => {
				if (!abort.signal.aborted) setError(String(err));
			},
		);
		return () => abort.abort();
	});
	return (
		<div className="space-y-2">
			<label className="block">
				{l.repository}
				<select name="source" required className={INPUT_FIELD} defaultValue="">
					<option value="" disabled>
						{l.choose}
					</option>
					{repositories?.map((path) => (
						<option key={path} value={path}>
							{path}
						</option>
					))}
				</select>
			</label>
			<p className="break-all font-mono text-xs text-ink-3">{sources}</p>
			{error ? (
				<p role="alert" className="text-blocked">
					{error}
				</p>
			) : !repositories ? (
				<p role="status">{l.scanning}</p>
			) : (
				!repositories.length && <p role="status">{l.noRepos}</p>
			)}
			{(repositories || error) && (
				<Button size="sm" onClick={() => setAttempt((a) => a + 1)}>
					{error ? t("common.retry") : l.refresh}
				</Button>
			)}
		</div>
	);
}

function OperationFields({ state, kind, pick }: { state: Management; kind: Operation["kind"]; pick: boolean }) {
	const { locale, t } = useI18n();
	const l = projectLabels(locale);
	return (
		<>
			{kind === "create" && (
				<>
					<label className="block">
						{l.name}
						<input name="name" className={INPUT_FIELD} required maxLength={120} />
					</label>
					<label className="block">
						{l.folder}
						<input
							name="folder"
							className={INPUT_FIELD}
							required
							pattern="[A-Za-z0-9][A-Za-z0-9_\-]{0,79}"
							placeholder="my-workspace"
						/>
					</label>
				</>
			)}
			{pick && <RepositoryPicker sources={state.sources} />}
			{kind === "register" && (
				<>
					<div className="grid gap-3 sm:grid-cols-[1fr_9rem]">
						<label>
							{t("init.projectNameHeading")}
							<input name="name" maxLength={120} className={INPUT_FIELD} />
						</label>
						<label>
							{t("init.taskPrefix")}
							<input name="prefix" pattern="[a-zA-Z]+" placeholder="task" className={INPUT_FIELD} />
						</label>
					</div>
					<label className="flex items-center gap-2">
						<input type="checkbox" name="architecture" />
						{l.newMap}
					</label>
				</>
			)}
		</>
	);
}

export default function WorkspaceSetup({
	state,
	operation,
	onClose,
}: {
	state: Management;
	operation: Operation;
	onClose: () => void;
}) {
	const { locale, t } = useI18n();
	const l = projectLabels(locale);
	const { kind, project } = operation;
	const dialog = useRef<HTMLDialogElement>(null);
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState("");
	const pick = ["register", "import", "relocate", "checkout"].includes(kind);
	useEffect(() => {
		const element = dialog.current;
		if (!element) return;
		element.showModal();
		return () => element.close();
	}, []);
	async function submit(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		if (busy || kind === "initialize") return;
		const data = new FormData(event.currentTarget);
		const value = (field: string) => String(data.get(field) ?? "").trim();
		setBusy(true);
		setError("");
		try {
			await managementRequest({
				mode: kind === "create" || kind === "checkout" ? kind : "open",
				folder: operation.folder ?? (kind === "create" ? value("folder") : state.folder),
				name: value("name"),
				consent: true,
				action: kind === "create" || kind === "checkout" || kind === "open" ? undefined : kind,
				key: project?.id,
				revision: state.revision,
				members: data.getAll("members").map(String),
				parent: value("parent"),
				projects: pick
					? [
							{
								source: value("source"),
								name: value("name"),
								prefix: value("prefix"),
								architecture: data.has("architecture"),
							},
						]
					: [],
			});
			window.location.assign(kind === "checkout" ? "/" : "/projects");
		} catch (err) {
			setError(err instanceof Error ? err.message : String(err));
			setBusy(false);
		}
	}
	const note = {
		project: "",
		organization: "",
		rename: "",
		move: "",
		create: l.createNote,
		open: l.openNote,
		import: l.importNote,
		restore: l.restoreNote,
		detach: l.detachNote,
		relocate: l.relocateNote,
		register: "",
		checkout: "",
		initialize: l.localNote,
	}[kind];
	return (
		<dialog
			ref={dialog}
			aria-labelledby="operation-title"
			onCancel={(event) => {
				event.preventDefault();
				if (!busy) onClose();
			}}
			className="m-auto max-h-[90dvh] w-[calc(100%-2rem)] max-w-xl overflow-y-auto rounded-panel border border-line bg-surface p-5 text-sm text-ink shadow-xl backdrop:bg-black/40 sm:p-6"
		>
			<div className="absolute right-3 top-3">
				<IconButton disabled={busy} label={t("common.close")} onClick={onClose}>
					<CloseIcon />
				</IconButton>
			</div>
			{kind === "initialize" ? (
				<>
					<p className="mb-3 pr-8 text-ink-2">{note}</p>
					<ProjectInitializationForm onBusy={setBusy} onInitialized={() => window.location.assign("/")} />
				</>
			) : (
				<form onSubmit={submit} className="space-y-4" aria-busy={busy}>
					<h2 id="operation-title" className="pr-8 text-lg font-semibold tracking-tight">
						{l[kind]}
					</h2>
					{project && (
						<div className="break-all rounded-control bg-paper p-3">
							<strong>{project.name || project.id}</strong>
							<p className="font-mono text-xs text-ink-2">
								{project.id} · {project.sourceRoot ?? project.path}
							</p>
						</div>
					)}
					{note && <p className="text-ink-2">{note}</p>}
					{(kind === "open" || kind === "create") && (
						<p className="break-all font-mono text-xs">
							{state.storage}
							{operation.folder && " / " + operation.folder}
						</p>
					)}
					{(kind === "project" || kind === "organization" || kind === "rename") && (
						<label className="block">
							{l.scopeName}
							<input className={INPUT_FIELD} name="name" defaultValue={project?.name} maxLength={120} required />
						</label>
					)}
					{(kind === "project" || kind === "organization") && (
						<label className="block">
							{l.members}
							<select name="members" multiple required className={INPUT_FIELD}>
								{groupCandidates(state.members, kind).map((m) => (
									<option key={m.id} value={m.id}>
										{m.id === "." ? state.name : m.name} · {m.id}
									</option>
								))}
							</select>
						</label>
					)}
					{kind === "move" && project && (
						<label className="block">
							{l.parent}
							<select name="parent" required defaultValue="" className={INPUT_FIELD}>
								<option value="" disabled>
									{l.parent}
								</option>

								{moveTargets([...state.members, ...state.detached], project).map((m) => (
									<option key={m.id} value={m.id}>
										{m.id === "." ? state.name : m.name} · {m.id}
									</option>
								))}
							</select>
						</label>
					)}
					<OperationFields state={state} kind={kind} pick={pick} />
					{error && (
						<p className="break-words text-blocked" role="alert">
							{error}
						</p>
					)}
					<div className="flex flex-wrap justify-end gap-2 border-t border-line pt-4">
						<Button disabled={busy} onClick={onClose}>
							{t("common.cancel")}
						</Button>
						<Button type="submit" variant={kind === "detach" ? "destructive" : "primary"} loading={busy}>
							{busy ? l.working : l[kind]}
						</Button>
					</div>
				</form>
			)}
		</dialog>
	);
}
