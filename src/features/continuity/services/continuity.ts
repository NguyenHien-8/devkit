import { join } from "node:path";
import { isFileLockHeld, withFileLock } from "../../../../shared/file-lock.ts";
import type { Core } from "../../../app/devkit.ts";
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
import { assess, gitState, measure, references, relatedState } from "./evidence.ts";

export const actions = [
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
	store?: string;
	session?: string;
	expected?: string;
	acceptDrift?: boolean;
	recoverPrevious?: boolean;
	confirmStopped?: boolean;
	require?: string[];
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
	timeoutMs?: number;
};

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

async function inspect(c: Context, state: State, related?: string[]) {
	const live = await c.current(state.task);
	if (live.task.createdDate !== state.created) throw new Error("Task identity changed.");
	const git = await gitState(c.source);
	const { drift, results } = await assess(c.core, state, git, related);
	if (live.revision !== state.revision) drift.push("task");
	const unresolved = state.required.filter(
		(key) => !results.some((item) => item.name === key && ["review-required", "reusable"].includes(item.status)),
	);
	const unfinished = results.some((item) => item.status === "unfinished");
	const running = unfinished && (await isFileLockHeld(runLock(c, state.task)));
	const ready =
		!drift.length &&
		!unresolved.length &&
		results.every((item) => ["reusable", "review-required"].includes(item.status));
	await c.check();
	return { git, drift, results, unresolved, unfinished, running, ready, live };
}

async function save(c: Context, id: string, old: State | undefined, o: Options) {
	const observation = old ? await inspect(c, old, o.related) : undefined;
	const live = observation?.live ?? (await c.current(id));
	if (observation?.drift.length && !o.acceptDrift)
		throw new Error("Inspect changes with resume before save --accept-drift.");
	if (observation?.unfinished && (!o.confirmStopped || observation.running))
		throw new Error("Check the operation and use --confirm-stopped only after it stops.");
	const git = observation ? observation.git : await gitState(c.source);
	const paths = [...new Set([...(old?.references.map((item) => item.path) ?? []), ...(o.input ?? [])])];
	if (paths.length > 32) throw new Error("Too many pinned inputs.");
	if (observation?.drift.includes("related-authorization")) throw new Error("Repeat the original --related keys.");
	const related = o.related?.length ? await relatedState(c.core, o.related) : undefined;
	const changedInputs =
		hash(related ?? []) !== hash(old?.related ?? []) || paths.length !== (old?.references.length ?? 0);
	if (!c.source && paths.length) throw new Error("Choose a repository for input references.");
	const checks =
		old?.checks.map((item) => {
			if (item.status === "running") return { ...item, status: "interrupted" };
			if (
				item.status === "passed" &&
				(changedInputs || observation?.results.some((r) => r.name === item.name && r.status === "stale"))
			)
				return { ...item, status: "stale" };
			return item;
		}) ?? [];
	const state: State = {
		version: 1,
		owner: c.owner,
		agent: c.agent,
		task: id,
		created: live.task.createdDate,
		revision: live.revision,
		at: new Date().toISOString(),
		parent: o.expected ?? null,
		git,
		progress: progress(o, old?.progress),
		required: [...new Set([...(old?.required ?? []), ...(o.require ?? []).map(label)])],
		references: await references(c.core, paths),
		related,
		checks,
		closed: false,
	};
	return { id: await c.publish(state, o.recoverPrevious), task: id };
}
async function run(c: Context, state: State, o: Options, signal: AbortSignal) {
	const check = o.check;
	if (!o.allowExecution || !check || !["test", "biome", "types", "build"].includes(check) || !c.source)
		throw new Error("Select a trusted repository check and pass --allow-execution.");
	const timeout = o.timeoutMs ?? 600000;
	if (!Number.isSafeInteger(timeout) || timeout < 1 || timeout > 86400000) throw new Error("Invalid timeout.");
	if ((check !== "test" && (o.profile || o.file)) || (o.profile && o.file))
		throw new Error("Only test accepts one file or profile.");
	const name = label(o.name ?? check);
	if (["test", "biome", "types", "build"].includes(name) && name !== check) throw new Error("Reserved check name.");
	const request: Measurement = {
		name,
		check,
		file: o.file === undefined ? undefined : referencePath(o.file),
		profile: o.profile === undefined ? undefined : label(o.profile),
		status: "running",
		portable: false,
		verified: false,
	};
	const existing = state.checks.find((item) => item.name === name);
	if (
		existing &&
		(existing.check !== request.check || existing.file !== request.file || existing.profile !== request.profile)
	)
		throw new Error("Use a new name for a different check.");
	return withFileLock(runLock(c, state.task), { retries: 0 }, async () => {
		const others = state.checks.filter((item) => item.name !== name);
		const begin = { ...state, checks: [...others, request], review: undefined };
		const before = await c.publish(begin);
		await c.check();
		const result = await measure(c.core, request, timeout, signal);
		const after = await inspect(c, begin, o.related);
		if (after.drift.length) {
			result.status = "stale";
			result.verified = false;
			result.portable = false;
		}
		const end = {
			...begin,
			at: new Date().toISOString(),
			parent: before,
			checks: [...others, result],
		};
		const id = await c.publish(end, false, after.live.revision);
		return { id, before, task: state.task, result, outcome: result.status };
	});
}
export async function continuity(
	core: Core,
	action: Action,
	taskId: string | undefined,
	o: Options,
	signal = new AbortController().signal,
) {
	let task = taskId;
	const c = await context(core, o.agent, o.store);
	if (action === "storage") return { folder: c.disk.folder };
	if (action === "discover")
		return { items: await c.discover(o.session), binding: o.session ? c.disk.bound(o.session) : undefined };
	if (action === "bootstrap") {
		const eligible = (await c.discover(o.session)).filter((item) => !item.closed);
		if (eligible.length !== 1 || eligible[0]?.damaged || !eligible[0])
			throw new Error("No unique active checkpoint. Discover and select an exact Task.");
		task = eligible[0].task;
	}
	if (!task) throw new Error("Supply the exact Task ID.");
	if (o.recoverPrevious && action !== "save" && action !== "resume")
		throw new Error("Use previous recovery with resume or save.");
	const snapshot = c.disk.load(task, o.recoverPrevious);
	const previous = snapshot?.state;
	const read = ["resume", "bootstrap", "status", "verify"].includes(action);
	if (!read && snapshot?.id !== o.expected)
		throw new Error("Read status and supply the latest --expected checkpoint ID.");
	if (!read && action !== "export" && previous?.closed) throw new Error("Checkpoint closed.");
	if (action === "save") {
		const id = task;
		if (o.recoverPrevious) {
			if (!previous) throw new Error("No previous checkpoint.");
			return withFileLock(runLock(c, id), { retries: 0 }, () => save(c, id, previous, o));
		}
		return save(c, id, previous, o);
	}
	if (!snapshot || !previous) throw new Error("No checkpoint in this scope.");
	const { live, git, drift, results, unresolved, unfinished, running, ready } = await inspect(c, previous, o.related);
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
	if (read)
		return {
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
			git,
			savedGit: previous.git,
			drift,
			results,
			unresolved,
			operation: unfinished ? (o.recoverPrevious ? "historical" : running ? "running" : "interrupted") : undefined,
			review: previous.review,
			ready: ready && !o.recoverPrevious && !previous.closed,
			verified:
				ready && !o.recoverPrevious && results.length > 0 && results.every((item) => item.status === "reusable"),
		};
	if (c.disk.load(task)?.id !== snapshot.id) throw new Error("Checkpoint changed.");
	if (action === "bind") {
		if (!o.session) throw new Error("Supply --session.");
		await c.disk.bind(o.session, task, snapshot.id, o.replaceBinding);
		return { task, id: snapshot.id, session: o.session, binding: c.disk.taskKey(task) };
	}
	if (drift.length || unfinished) throw new Error("Reconcile drift or unfinished work with resume and save.");
	const state = { ...previous, parent: snapshot.id, at: new Date().toISOString() };
	if (action === "run") return run(c, state, o, signal);
	if (action === "export") {
		if (!o.confirmExport) throw new Error("Review recipients and pass --confirm-export.");
		return { handoff, sha256: hash(handoff) };
	}
	if (!ready) throw new Error("Complete required checks with current evidence first.");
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
	return { task, id: await c.publish(state), closed: state.closed };
}
