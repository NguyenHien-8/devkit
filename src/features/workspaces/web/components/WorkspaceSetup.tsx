import { useState, useEffect } from "react";
import type { SetupInput, setupOptions } from "../../services/setup";
import type { Selection } from "../../services/external";
import { INPUT_FIELD } from "../../../../shared/web/components/ui";
import BrandMark from "../../../../shared/web/components/BrandMark";

type Options = Awaited<ReturnType<typeof setupOptions>>;
async function request(input?: SetupInput) {
	const response = await fetch("/api/setup", {
		method: input ? "POST" : "GET",
		headers: { "X-DevKit-Setup": "1", "Content-Type": "application/json" },
		body: input ? JSON.stringify(input) : undefined,
	});
	if (response.status === 403)
		throw new Error("Setup is closed. Restart the local browser with --setup and --storage-parent.");
	const result = await response.json();
	if (!response.ok) throw new Error(result.error);
	return result;
}

const modes = [
	["create", "New workspace", "Store records outside Git"],
	["open", "Open workspace", "Use an existing directory"],
	["local", "Repository-local", "Write to one checkout"],
] as const;

export default function WorkspaceSetup() {
	const [options, setOptions] = useState<Options>();
	const [mode, setMode] = useState<SetupInput["mode"]>("create");
	const [action, setAction] = useState<SetupInput["action"]>();
	const [key, setKey] = useState("");
	function resetSelection() {
		setProjects([]);
		setConsent(false);
		setKey("");
		setAction(undefined);
	}
	const [name, setName] = useState("");
	const [folder, setFolder] = useState("");
	const [projects, setProjects] = useState<Selection[]>([]);
	const [consent, setConsent] = useState(false);
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState("");
	const [refresh, setRefresh] = useState(0);
	useEffect(() => {
		let active = true;
		setError("");
		request().then(
			(data) => {
				if (active) setOptions(data);
			},
			(err) => {
				if (active) setError(err.message);
			},
		);
		return () => {
			active = false;
		};
	}, [refresh]);
	function update(source: string, patch: Partial<Selection>) {
		setProjects((current) => current.map((item) => (item.source === source ? { ...item, ...patch } : item)));
	}
	async function submit() {
		setBusy(true);
		setError("");
		try {
			await request({ mode, name, folder, projects, consent, action, key });
			window.location.replace("/");
		} catch (err) {
			setError(err instanceof Error ? err.message : String(err));
			setBusy(false);
		}
	}
	const hasSelection = projects.length > 0;
	const single = mode !== "create";
	const managing = mode === "open" && action;
	const needsRepository = mode !== "open" || action === "register" || action === "relocate";
	const changeReady = (!needsRepository || hasSelection) && (!action || action === "register" || (key && consent));
	const canSubmit =
		options &&
		((mode === "open" && folder && changeReady) ||
			(mode === "local" && hasSelection && consent) ||
			(mode === "create" && hasSelection && name.trim() && folder));
	return (
		<main className="min-h-screen bg-paper text-ink px-5 py-10">
			<form
				className="mx-auto max-w-3xl space-y-6"
				onSubmit={(event) => {
					event.preventDefault();
					void submit();
				}}
			>
				<BrandMark />
				<h1 className="text-2xl font-semibold">Set up your workspace</h1>
				<fieldset disabled={busy} className="space-y-5">
					<div className="grid gap-3 sm:grid-cols-3">
						{modes.map(([id, label, detail]) => (
							<button
								key={id}
								type="button"
								aria-pressed={mode === id}
								className={`rounded-panel border p-4 text-left ${mode === id ? "border-ink bg-surface shadow-xs" : "border-line hover:bg-surface"}`}
								onClick={() => {
									setMode(id);
									resetSelection();
									setFolder("");
									setError("");
								}}
							>
								<strong className="block text-sm">{label}</strong>
								<span className="text-xs text-ink-3">{detail}</span>
							</button>
						))}
					</div>
					{options && mode !== "local" && (
						<section className="rounded-panel border border-line bg-surface p-5 space-y-3">
							<h2 className="font-semibold">Data directory</h2>
							<p className="font-mono text-xs break-all text-ink-3">{options.storage}</p>
							{mode === "open" ? (
								<label className="block text-sm">
									Workspace
									<select
										className={INPUT_FIELD}
										value={folder}
										onChange={(e) => {
											resetSelection();
											setFolder(e.target.value);
										}}
									>
										<option value="">
											{options.workspaces.length ? "Choose a workspace" : "No external workspaces found"}
										</option>
										{options.workspaces.map((item) => (
											<option key={item}>{item}</option>
										))}
									</select>
								</label>
							) : (
								<div className="grid gap-4 sm:grid-cols-2">
									<label className="text-sm">
										Workspace name
										<input
											required
											className={INPUT_FIELD}
											placeholder="Product engineering"
											value={name}
											onChange={(e) => setName(e.target.value)}
										/>
									</label>
									<label className="text-sm">
										New folder
										<input
											required
											className={INPUT_FIELD}
											pattern="[a-zA-Z0-9][a-zA-Z0-9_\-]{0,79}"
											placeholder="product"
											value={folder}
											onChange={(e) => setFolder(e.target.value)}
										/>
									</label>
								</div>
							)}
						</section>
					)}
					{options && mode === "open" && folder && (
						<section className="rounded-panel border border-line bg-surface p-5 space-y-3">
							<label className="block text-sm">
								Project management
								<select
									className={INPUT_FIELD}
									value={action ?? ""}
									onChange={(e) => {
										resetSelection();
										setAction((e.target.value || undefined) as SetupInput["action"]);
									}}
								>
									<option value="">Open without changes</option>
									<option value="register">Add a repository</option>
									<option value="relocate">Reconnect a moved repository</option>
									<option value="detach">Detach a project and retain records</option>
								</select>
							</label>
							{(action === "relocate" || action === "detach") && (
								<>
									<label className="block text-sm">
										Project
										<select
											className={INPUT_FIELD}
											value={key}
											onChange={(e) => {
												setConsent(false);
												setKey(e.target.value);
											}}
										>
											<option value="">Choose a project</option>
											{options.members[folder]?.map((member) => (
												<option key={member.id} value={member.id}>
													{member.name} · {member.id}
													{member.offline ? " (offline)" : ""}
												</option>
											))}
										</select>
									</label>
									<label className="block text-sm">
										<input checked={consent} type="checkbox" onChange={(e) => setConsent(e.target.checked)} /> Confirm
										this change to the selected project
									</label>
								</>
							)}
						</section>
					)}
					{options && needsRepository && (
						<section className="rounded-panel border border-line bg-surface p-5 space-y-3">
							<div className="flex items-center justify-between">
								<h2 className="font-semibold">Repositories</h2>
								<span className="text-sm text-ink-3">{projects.length} selected</span>
							</div>
							<p className="font-mono text-xs text-ink-3 break-all">{options.sources}</p>
							{!options.repositories.length && (
								<p>No Git checkouts found. Choose another source folder with --setup.</p>
							)}
							{options.repositories.map((source) => {
								const selected = projects.find((p) => p.source === source);
								return (
									<div key={source} className="space-y-3 border-t border-line pt-3">
										<label className="flex gap-3 items-center text-sm break-all">
											<input
												type={single ? "radio" : "checkbox"}
												name="repositories"
												checked={!!selected}
												onChange={(e) => {
													setConsent(false);
													setProjects(
														e.target.checked
															? [...(single ? [] : projects), { source, name: source.split(/[\\/]/).pop() }]
															: projects.filter((p) => p.source !== source),
													);
												}}
											/>
											{source.slice(options.sources.length + 1) || source}
										</label>
										{selected && action !== "relocate" && (
											<div className="grid gap-3 sm:grid-cols-3 items-center pl-6 text-sm">
												<label>
													Project name
													<input
														required
														className={INPUT_FIELD}
														value={selected.name}
														onChange={(e) => update(source, { name: e.target.value })}
													/>
												</label>
												<label>
													Task prefix
													<input
														className={INPUT_FIELD}
														placeholder="TASK"
														pattern="[A-Za-z]*"
														value={selected.prefix ?? ""}
														onChange={(e) => update(source, { prefix: e.target.value })}
													/>
												</label>
												<label>
													<input
														type="checkbox"
														checked={!!selected.architecture}
														onChange={(e) => update(source, { architecture: e.target.checked })}
													/>{" "}
													Initialize architecture
												</label>
											</div>
										)}
									</div>
								);
							})}
							{mode === "local" && (
								<label className="block text-sm">
									<input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} /> Allow
									DevKit records and selected architecture files in this checkout.
								</label>
							)}
						</section>
					)}
				</fieldset>
				{error && (
					<p role="alert" className="rounded-panel border border-line bg-surface p-4 text-sm">
						{error}
					</p>
				)}
				<div className="flex items-center justify-between gap-3">
					<button
						type="button"
						className="text-sm underline"
						disabled={busy}
						onClick={() => {
							setOptions(undefined);
							resetSelection();
							setFolder("");
							setRefresh(refresh + 1);
						}}
					>
						Refresh folders
					</button>
					<span role="status" className="text-sm">
						{busy ? "Verifying workspace…" : !options && !error ? "Looking for repositories…" : ""}
					</span>
					<button
						type="submit"
						className="rounded-lg bg-ink text-paper px-5 py-2 text-sm font-semibold disabled:opacity-40"
						disabled={!canSubmit || busy}
					>
						{managing
							? "Apply and open"
							: mode === "open"
								? "Open workspace"
								: mode === "local"
									? "Initialize project"
									: "Create workspace"}
					</button>
				</div>
			</form>
		</main>
	);
}
