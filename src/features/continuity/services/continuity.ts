import { join } from "node:path";
import { assertActiveLocksHeld, isFileLockHeld, ownsFileLock, withFileLock } from "../../../../shared/file-lock.ts";
import type { Core } from "../../../app/devkit.ts";
import { planningId } from "../../planning/domain/records.ts";
import { inspectPlan } from "../../planning/services/planning.ts";
import { selectedQuality, taskQuality } from "../../planning/services/quality.ts";
import type { Task } from "../../tasks/types/tasks.ts";
import {
	brief,
	hash,
	label,
	type Measurement,
	type Progress,
	referencePath,
	type State,
} from "../domain/checkpoint.ts";
import { type Context, context } from "./context.ts";
import { assess, gitState, measure, reconcileBuildOutput, references, relatedState } from "./evidence.ts";

export const actions = [
	"start",
	"save",
	"status",
	"verify",
	"resume",
	"discover",
	"bootstrap",
	"bind",
	"storage",
	"export",
	"review",
	"close",
	"run",
] as const;
type Action = (typeof actions)[number];
export type Options = Partial<Progress> & {
	agent: string;
	taskCreated?: string;
	store?: string;
	session?: string;
	expected?: string;
	acceptDrift?: boolean;
	recoverPrevious?: boolean;
	confirmStopped?: boolean;
	require?: string[];
	retireInput?: string[];
	retireCheck?: string[];
	scopeChange?: string;
	sameSession?: boolean;
	input?: string[];
	related?: string[];
	replaceBinding?: string;
	confirmExport?: boolean;
	handoff?: string;
	confirmAcceptance?: boolean;
	review?: string;
	allowExecution?: boolean;
	check?: Measurement["check"];
	name?: string;
	file?: string;
	profile?: string;
	artifact?: string;
	revalidateProfile?: boolean;
	timeoutMs?: number;
};

// Only this live Core can carry observed checks across its own successful publications.
// The snapshot digest covers owner, agent, Task identity, parent and every measurement.
const observations = new WeakMap<Core | Context, { folder: string; id: string; names: Set<string> }>();

function progress(o: Options, old?: Progress): Progress {
	function get(field: keyof Progress) {
		const text = o[field] ?? old?.[field];
		if (!text && ["scope", "next", "objective"].includes(field))
			throw new Error("Supply --scope, --objective and --next on the first save.");
		return brief(text ?? "none");
	}
	return {
		objective: get("objective"),
		scope: get("scope"),
		completed: get("completed"),
		pending: get("pending"),
		decisions: get("decisions"),
		blockers: get("blockers"),
		next: get("next"),
	};
}
function runLock(c: Context, id: string) {
	return join(c.disk.folder, c.disk.taskKey(id) + ".run.lock");
}

// If either directory is removed, the other still excludes takeover while the
// supervisor drains. withFileLock rejects immediately on a compromised heartbeat.
async function exclusive<T>(c: Context, id: string, fn: (lost: AbortSignal) => Promise<T>) {
	const lost = new AbortController();
	async function hold(path: string, work: () => Promise<T>) {
		let pending: Promise<T> | undefined;
		try {
			return await withFileLock(path, { retries: 0, onCompromised: () => lost.abort() }, () => {
				assertActiveLocksHeld();
				pending = work();
				return pending;
			});
		} finally {
			if (lost.signal.aborted) await pending?.catch(() => undefined);
		}
	}
	const lock = runLock(c, id);
	return hold(lock + ".guard", () => hold(lock, () => fn(lost.signal)));
}

// Checkpoints retain a digest only. Resolve current links locally, without copying
// user-authored requirements or supporting documents into portable handoffs.
async function currentPlanning(c: Context, task: Task, includeQuality = false) {
	if (!task.specification) return;
	const specification = planningId(task.specification);
	try {
		const detail = await inspectPlan(c.core, "specification", task.specification, includeQuality);
		if ("basis" in detail) {
			const row = detail.tasks.find((t) => t.id === task.id);
			if (row && !row.ambiguous)
				return {
					specification,
					revision: detail.record.revision,
					basis: detail.basis,
					milestone: task.milestone,
					roadmap: detail.roadmap && planningId(detail.roadmap),
					evidence: detail.evidence,
					issues: detail.issues,
					dependencies: row.dependencies,
					verificationBlockers: row.verificationBlockers,
					references: detail.record.references,
					links: { specification: detail.reference, milestone: detail.record.parent, roadmap: detail.roadmap },
					archived: detail.record.archived,
				};
		}
	} catch {
		/* A broken link must not hide the existing recovery information. */
	}
	return { specification, unavailable: true };
}
function qualityPins(state: State) {
	return state.references.length || state.related?.length ? hash([state.references, state.related]) : undefined;
}
async function inspect(c: Context, state: State, related?: string[], signal?: AbortSignal) {
	const live = await c.current(state.task);
	if (live.task.createdDate !== state.created) throw new Error("Task identity changed.");
	const git = await gitState(c.source, signal);
	const quality = state.checks.some((item) => item.check === "quality" && item.status === "running")
		? undefined
		: await taskQuality(c.core, live.task, undefined, c, signal, qualityPins(state));
	const { drift, results } = await assess(c.core, state, git, live.task, related, signal, quality);
	if (state.mount !== c.basis) {
		drift.push("owner");
		for (const item of results)
			if (item.status === "reusable" || item.status === "review-required") item.status = "stale";
	}
	if (live.revision !== state.revision) drift.push("task");
	const planning = await currentPlanning(c, live.task);
	if (planning?.unavailable || (planning ? hash(planning) : undefined) !== state.planningDigest) drift.push("planning");
	const unresolved = state.required.filter(
		(key) => !results.some((item) => item.name === key && ["review-required", "reusable"].includes(item.status)),
	);
	if (quality?.verdict === "blocked" && !unresolved.includes("quality")) unresolved.push("quality");
	const unfinished = results.some((item) => item.status === "unfinished");
	const lock = runLock(c, state.task);
	const running =
		unfinished && !ownsFileLock(lock) && ((await isFileLockHeld(lock)) || (await isFileLockHeld(lock + ".guard")));
	const ready =
		!drift.length &&
		!unresolved.length &&
		results.every((item) => ["reusable", "review-required"].includes(item.status));
	await c.check();
	return { git, drift, results, unresolved, unfinished, running, ready, live, planning, quality };
}

async function save(c: Context, id: string, old: State | undefined, o: Options, signal?: AbortSignal) {
	const observation = old ? await inspect(c, old, o.related, signal) : undefined;
	const live = observation?.live ?? (await c.current(id));
	if (o.taskCreated !== undefined && live.task.createdDate !== o.taskCreated) throw new Error("Task identity changed.");
	if (observation?.drift.length && !o.acceptDrift)
		throw new Error("Inspect changes with resume before save --accept-drift.");
	if (observation?.unfinished && (!o.confirmStopped || observation.running))
		throw new Error("Check the operation and use --confirm-stopped only after it stops.");
	const git = observation ? observation.git : await gitState(c.source, signal);
	const retired = new Set(o.retireInput?.map(referencePath));
	const removed = new Set(o.retireCheck?.map(label));
	if (retired.size || removed.size) {
		if (!old || !o.scopeChange) throw new Error("Explain the authorized retirement with --scope-change.");
		for (const path of retired) {
			if (!old.references.some((item) => item.path === path) || o.input?.includes(path))
				throw new Error("Choose a distinct existing input to retire.");
		}
		for (const key of removed) {
			if (old.required.includes(key) || o.require?.includes(key)) throw new Error("Cannot retire a required check.");
			if (!old.checks.some((item) => item.name === key)) throw new Error("Unknown check to retire.");
		}
	} else if (o.scopeChange !== undefined) throw new Error("Select obsolete inputs or checks to retire.");
	const kept = old?.references.filter((item) => !retired.has(item.path)) ?? [];
	const paths = [...new Set([...kept.map((item) => item.path), ...(o.input ?? [])])];
	if (paths.length > 32) throw new Error("Too many pinned inputs.");
	if (observation?.drift.includes("related-authorization")) throw new Error("Repeat the original --related keys.");
	const related = o.related?.length ? await relatedState(c.core, o.related, signal) : undefined;
	const changedInputs =
		hash(related ?? []) !== hash(old?.related ?? []) || retired.size > 0 || paths.length !== kept.length;
	if (!c.source && paths.length) throw new Error("Choose a repository for input references.");
	const checks =
		old?.checks
			.filter((item) => !removed.has(item.name))
			.map((item) => {
				const status = observation?.results.find((r) => r.name === item.name)?.status;
				if (item.status === "running") return { ...item, status: "interrupted" };
				if (item.status === "passed" && (changedInputs || status === "stale"))
					return { ...item, status: "stale", verified: false, portable: false };
				return status === "review-required" ? { ...item, portable: false } : item;
			}) ?? [];
	const planning = observation ? observation.planning : await currentPlanning(c, live.task);
	const state: State = {
		version: 1,
		owner: c.owner,
		mount: c.basis,
		agent: c.agent,
		task: id,
		created: live.task.createdDate,
		planningDigest: planning ? hash(planning) : undefined,
		revision: live.revision,
		at: new Date().toISOString(),
		parent: o.expected ?? null,
		git,
		progress: progress(o, old?.progress),
		scopeChange: o.scopeChange === undefined ? undefined : brief(o.scopeChange),
		required: [...new Set([...(old?.required ?? []), ...(o.require ?? []).map(label)])],
		references: await references(c.core, paths),
		related,
		checks,
		closed: false,
	};
	return { id: await c.publish(state, o.recoverPrevious, state.revision, signal), task: id };
}
async function run(
	c: Context,
	state: State,
	o: Options,
	signal: AbortSignal,
	live: Awaited<ReturnType<Context["current"]>>,
	results: Awaited<ReturnType<typeof assess>>["results"],
) {
	const check = o.check;
	if (!o.allowExecution || !check || !["test", "biome", "types", "build", "quality"].includes(check) || !c.source)
		throw new Error("Select a trusted repository check and pass --allow-execution.");
	if (check === "quality" && !selectedQuality(live.task))
		throw new Error("Add a quality-profile:<name> reference to this Task.");
	const timeout = o.timeoutMs ?? 600000;
	if (!Number.isSafeInteger(timeout) || timeout < 1 || timeout > 86400000) throw new Error("Invalid timeout.");
	if ((check !== "test" && (o.profile || o.file)) || (o.profile && o.file))
		throw new Error("Only test accepts one file or profile.");
	const name = label(o.name ?? check);
	const next = o.next === undefined ? undefined : brief(o.next);
	if (o.artifact !== undefined && check !== "build") throw new Error("Only build accepts --artifact.");
	if (["test", "biome", "types", "build"].includes(name) && name !== check) throw new Error("Reserved check name.");
	const request: Measurement = {
		name,
		check,
		file: o.file === undefined ? undefined : referencePath(o.file),
		profile: o.profile === undefined ? undefined : label(o.profile),
		artifact: o.artifact === undefined ? undefined : referencePath(o.artifact),
		status: "running",
		portable: false,
		verified: false,
	};
	const existing = state.checks.find((item) => item.name === name);
	if (existing && existing.check !== check) throw new Error("Use a new name for a different check kind.");
	const replacing =
		existing &&
		(existing.file !== request.file || existing.profile !== request.profile || existing.artifact !== request.artifact);
	if (replacing && !o.scopeChange) throw new Error("Use a new name or explain replacement with --scope-change.");
	if (
		o.revalidateProfile &&
		(!request.profile ||
			replacing ||
			!existing ||
			state.git?.dirty ||
			!state.git?.head ||
			!results.some((item) => item.name === name && item.canRevalidateProfile))
	)
		throw new Error("No reusable evidence for this exact profile. Run the affected tests.");
	if (!replacing && o.scopeChange !== undefined) throw new Error("Choose an existing selection to replace.");
	return exclusive(c, state.task, async (lost) => {
		const others = state.checks.filter((item) => item.name !== name);
		const begin = {
			...state,
			scopeChange: o.scopeChange === undefined ? undefined : brief(o.scopeChange),
			checks: [...others, request],
			review: undefined,
		};
		const before = await c.publish(begin);
		await c.check();
		assertActiveLocksHeld();
		const result = await measure(
			c.core,
			request,
			timeout,
			AbortSignal.any([signal, lost]),
			live.task,
			state.git,
			o.revalidateProfile ? existing : undefined,
			c,
			qualityPins(state),
		);
		assertActiveLocksHeld();
		const after = await inspect(c, begin, o.related, lost);
		const publishedOutput =
			after.drift.length === 1 &&
			after.drift[0] === "git" &&
			result.artifact &&
			(await reconcileBuildOutput(c.core, live.task, result, begin.git, after.git, lost).catch(() => false));
		if (after.drift.length && !publishedOutput) {
			result.status = "stale";
			result.verified = false;
			result.portable = false;
		}
		const end = {
			...begin,
			git: publishedOutput ? after.git : begin.git,
			at: new Date().toISOString(),
			parent: before,
			checks: [...others, result],
		};
		if (signal.aborted) Object.assign(result, { status: "cancelled", portable: false, verified: false });
		if (next && result.status === "passed" && (result.verified || check === "build")) {
			end.progress = { ...end.progress, next };
		}
		assertActiveLocksHeld();
		const id = await c.publish(end, false, after.live.revision);
		return {
			id,
			before,
			task: state.task,
			result,
			outcome: result.status,
			revalidated: o.revalidateProfile && result.status === "passed",
		};
	});
}
export async function continuity(
	core: Core,
	action: Action,
	taskId: string | undefined,
	o: Options,
	signal = new AbortController().signal,
) {
	const c = await context(core, o.agent, o.store);
	return dispatch(c, action, taskId, o, signal);
}

// Keep the original physical owner and storage pins across commands, even before a first save.
export async function openContinuitySession(core: Core, task: string, scope: Options) {
	const { agent, store, allowExecution } = scope;
	const related = scope.related?.slice();
	const c = await context(core, agent, store);
	const created = (await c.current(task)).task.createdDate;
	return async (
		action: "run" | "save" | "resume" | "status" | "review" | "close",
		args: Partial<Options>,
		signal: AbortSignal,
	) => {
		signal.throwIfAborted();
		if ((await c.current(task)).task.createdDate !== created) throw new Error("Task identity changed.");
		if (action === "run" && !allowExecution) throw new Error("Start the session with --allow-execution.");
		return dispatch(c, action, task, { ...args, agent, store, related }, signal, c);
	};
}

const readActions = ["resume", "bootstrap", "status", "verify", "discover", "storage"];
async function dispatch(
	c: Context,
	action: Action,
	taskId: string | undefined,
	o: Options,
	signal: AbortSignal,
	session?: Context,
) {
	// A read must still report a live operation while the writer owns the scope.
	if (readActions.includes(action)) {
		await c.check();
		const result = await perform(c, action, taskId, o, signal, session);
		await c.check();
		return result;
	}
	return c.guarded((control) => perform(c, action, taskId, o, control, session), signal);
}

async function perform(
	c: Context,
	action: Action,
	taskId: string | undefined,
	o: Options,
	signal: AbortSignal,
	session: Core | Context = c.core,
) {
	let task = taskId;
	if (action !== "run") signal.throwIfAborted();
	if (action === "storage") return { folder: c.disk.folder };
	if (action === "discover")
		return { items: await c.discover(o.session), binding: o.session ? c.disk.bound(o.session) : undefined };
	if (action === "bootstrap") {
		const eligible = (await c.discover(o.session)).filter((item) => item.state !== "closed");
		if (eligible.length !== 1 || eligible[0]?.damaged || !eligible[0])
			throw new Error("No unique active checkpoint. Discover and select an exact Task.");
		if (eligible[0].state === "reopened") throw new Error("Task reopened. Inspect the sealed checkpoint with resume.");
		if (eligible[0].state === "uncheckpointed")
			throw new Error(
				`No checkpoint for ${eligible[0].task}. Check continuity storage and Task notes before continuity start.`,
			);
		task = eligible[0].task;
	}
	if (!task) throw new Error("Supply the exact Task ID.");
	if (o.recoverPrevious && action !== "save" && action !== "resume")
		throw new Error("Use previous recovery with resume or save.");
	const snapshot = c.disk.load(task, o.recoverPrevious);
	if (action === "start") {
		if (snapshot?.state.closed) throw new Error("Checkpoint closed.");
		if (snapshot && o.taskCreated !== undefined && snapshot.state.created !== o.taskCreated)
			throw new Error("Task identity changed.");
		// A retried start must never replace an existing plan, acknowledge drift or steal a running check.
		const initial =
			snapshot ??
			(await save(
				c,
				task,
				undefined,
				{
					agent: c.agent,
					taskCreated: o.taskCreated,
					related: o.related,
					objective: o.objective ?? `Complete ${task} acceptance criteria`,
					scope: o.scope ?? `Only authorized work on ${task}`,
					next: o.next ?? "Inspect Task plan, notes and working changes before continuing",
					pending: "Review outstanding Task requirements",
				},
				signal,
			));
		const current = c.disk.load(task);
		if (!current || current.id !== initial.id) throw new Error("Checkpoint changed. Resume before proceeding.");
		const live = await c.current(task);
		if (live.task.createdDate !== current.state.created) throw new Error("Task identity changed.");
		return { task, id: current.id, created: !snapshot, progress: current.state.progress };
	}
	const previous = snapshot?.state;
	const folder = c.disk.folder;
	const last = observations.get(session);
	const observed = new Set(!o.recoverPrevious && last?.folder === folder && last.id === snapshot?.id ? last.names : []);
	function advance(id: string) {
		if (observed.size) observations.set(session, { folder, id, names: observed });
		else observations.delete(session);
	}
	const read = readActions.includes(action);
	if (!read && snapshot?.id !== o.expected)
		throw new Error("Read status and supply the latest --expected checkpoint ID.");
	if (!read && action !== "export" && previous?.closed) throw new Error("Checkpoint closed.");
	if (action === "save") {
		const id = task;
		if (o.recoverPrevious || previous?.checks.some((item) => item.status === "running")) {
			if (!previous) throw new Error("No previous checkpoint.");
			if (previous.checks.some((item) => item.status === "running") && !o.confirmStopped)
				throw new Error("Check the process and use --confirm-stopped.");
			observations.delete(session);
			return exclusive(c, id, (lost) => save(c, id, previous, o, AbortSignal.any([signal, lost]))).catch((error) => {
				if (error.code === "ELOCKED") throw new Error("Wait until the operation has stopped.");
				throw error;
			});
		}
		const saved = await save(c, id, previous, o, signal);
		for (const name of o.retireCheck ?? []) observed.delete(name);
		advance(saved.id);
		return saved;
	}
	if (!snapshot || !previous)
		throw new Error(
			"No checkpoint in this scope. Check project, agent and continuity storage. Inspect Task notes and working changes before continuity start.",
		);
	const { live, git, drift, results, unresolved, unfinished, running, ready, planning, quality } = await inspect(
		c,
		previous,
		o.related,
		action === "run" && signal.aborted ? undefined : signal,
	);
	const local = results.filter((item) => item.status === "review-required");
	const rerun = local.filter((item) => !observed.has(item.name)).map((item) => item.name);
	const handoff = {
		version: 1,
		task,
		agent: c.agent,
		id: snapshot.id,
		revision: live.revision,
		progress: previous.progress,
		checks: results.map(({ name, status }) => ({ name, status })),
	};
	if (o.handoff !== undefined && (o.handoff !== hash(handoff) || drift.length || o.recoverPrevious))
		throw new Error("Handoff does not match the current local checkpoint.");
	if (read) {
		const operation = unfinished ? (o.recoverPrevious ? "historical" : running ? "running" : "interrupted") : undefined;
		function recovery() {
			if (o.recoverPrevious) return "historical";
			if (previous?.closed) return live.done ? "closed" : "reopened";
			if (operation) return operation;
			if (drift.length) return "drift";
			if (results.some((item) => item.status === "stale")) return "stale";
			return ready && !rerun.length ? "ready" : "checks-pending";
		}
		return {
			recovery: recovery(),
			id: snapshot.id,
			task,
			status: live.task.status,
			at: previous.at,
			revision: live.revision,
			closed: previous.closed,
			previous: Boolean(o.recoverPrevious),
			progress: previous.progress,
			pinned: previous.references.map((item) => item.path),
			related: previous.related?.map(({ key, head }) => ({ key, head })),
			unchecked: { ac: live.ac, dod: live.dod },
			// The stable checkpoint digest excludes volatile gate results. Display the current reviewed claim.
			...(planning && {
				planning: quality || planning.evidence !== "missing" ? await currentPlanning(c, live.task, true) : planning,
			}),
			...(quality && { quality }),
			git,
			savedGit: previous.git,
			drift,
			results,
			unresolved,
			operation,
			review: previous.review,
			scopeChange: previous.scopeChange,
			required: previous.required,
			rerun,
			ready: ready && !rerun.length && !o.recoverPrevious && !previous.closed,
			verified:
				ready && !o.recoverPrevious && results.length > 0 && results.every((item) => item.status === "reusable"),
		};
	}
	if (c.disk.load(task)?.id !== snapshot.id) throw new Error("Checkpoint changed.");
	if (action === "bind") {
		if (drift.includes("owner")) throw new Error("Reconcile owner changes before binding.");
		if (!o.session) throw new Error("Supply --session.");
		await c.disk.bind(o.session, task, snapshot.id, o.replaceBinding);
		return { task, id: snapshot.id, session: o.session, binding: c.disk.taskKey(task) };
	}
	if (drift.length || unfinished) throw new Error("Reconcile drift or unfinished work with resume and save.");
	const state = { ...previous, parent: snapshot.id, at: new Date().toISOString() };
	if (action === "run") {
		const completed = await run(c, state, o, signal, live, results);
		const { name, status, verified, check } = completed.result;
		observed.delete(name);
		if (status === "passed" && (verified || check === "build")) observed.add(name);
		advance(completed.id);
		return completed;
	}
	if (action === "export") {
		if (!o.confirmExport) throw new Error("Review recipients and pass --confirm-export.");
		return { handoff, sha256: hash(handoff) };
	}
	if (!ready) throw new Error("Complete required checks with current evidence first.");
	if (rerun.length) throw new Error(`Rerun in a live continuity session before review and close: ${rerun.join(", ")}.`);
	if (local.length && !o.sameSession)
		throw new Error("Inspect evidence limitations before opting in with --same-session.");
	if (action === "review") {
		if (!o.review) throw new Error("Record explicit acceptance and review of outstanding evidence with --review.");
		state.review = brief(o.review);
	} else if (action === "close") {
		if (
			!state.review ||
			!o.confirmAcceptance ||
			!live.done ||
			live.ac.length ||
			live.dod.length ||
			state.progress.pending !== "none" ||
			state.progress.blockers !== "none"
		)
			throw new Error("Complete the Task, criteria, pending work, blockers and review before --confirm-acceptance.");
		state.closed = true;
	} else throw new Error("Unknown operation.");
	const id = await c.publish(state, false, state.revision, signal);
	if (state.closed) observations.delete(session);
	else advance(id);
	return { task, id, closed: state.closed };
}
