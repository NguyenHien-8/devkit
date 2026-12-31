import { externalWorkspace, inside } from "../../../shared/external-storage.ts";
import { scopeMap } from "../../features/architecture/services/scope-map.ts";
import { taskRevision } from "../../features/tasks/domain/task-fields.ts";
import type { Task } from "../../features/tasks/types/tasks.ts";
import { withScopeLocks } from "../../features/workspaces/services/external.ts";
import { describeScope, type Scope, scopes, subtree } from "../../features/workspaces/services/scopes.ts";
import { mapWorkspaceProjects } from "../../infrastructure/storage/workspace.ts";
import { assertRevision, RecordChangedError } from "../../shared/revision.ts";
import { Core } from "../devkit.ts";

export class RequestError extends Error {
	constructor(
		readonly code: number,
		message: string,
	) {
		super(message);
	}
}

function tool(name: string, description: string, fields: string[], write = false) {
	const properties = Object.fromEntries(
		fields.map((key) => [
			key,
			key === "confirm" ? { type: "boolean", const: true } : { type: "string", minLength: 1, maxLength: 512 },
		]),
	);
	return {
		name,
		description,
		inputSchema: { type: "object", properties, required: fields, additionalProperties: false },
		annotations: { readOnlyHint: !write, openWorldHint: false },
	};
}
const readTools = [
	tool("scopes", "List authorized scopes, their keys and revisions.", []),
	tool("resolve_scope", "Resolve an exact scope key and its capabilities.", ["scope"]),
	tool("records", "Read the selected owner's current tasks, drafts, milestones, documents and decisions.", ["scope"]),
	tool("search", "Search this scope and descendants, grouped by owner.", ["scope", "query"]),
	tool("architecture", "Read the saved C4 graph and separate dependency evidence without scanning.", ["scope"]),
];
const writes = [
	tool(
		"create_task",
		"Create a task in one authorized scope after confirmation.",
		["scope", "scopeRevision", "title", "confirm"],
		true,
	),
	tool(
		"edit_task",
		"Change one task title using the record revision and scope revision.",
		["scope", "scopeRevision", "id", "revision", "title", "confirm"],
		true,
	),
];
function taskRecord(task: Task) {
	const { id, title, description, status, labels, assignee, implementationPlan, implementationNotes, finalSummary } =
		task;
	return {
		id,
		title,
		description,
		status,
		labels,
		assignee,
		implementationPlan,
		implementationNotes,
		finalSummary,
		revision: taskRevision(task),
	};
}
async function records(core: Core) {
	const tasks = await core.loadWorkingCopyTasks();
	const drafts = await core.fs.listDrafts();
	const documents = await core.listDocuments();
	const decisions = await core.listDecisions();
	const milestones = await core.fs.listMilestones();
	return {
		tasks: tasks.map(taskRecord),
		drafts: drafts.map(taskRecord),
		documents: documents.map(({ id, title, rawContent }) => ({ id, title, content: rawContent })),
		decisions: decisions.map(({ id, title, rawContent }) => ({ id, title, content: rawContent })),
		milestones: milestones.map(({ id, title }) => ({ id, title })),
	};
}

export function object(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}
function validate(tool: ReturnType<typeof readTools.at>, args: unknown) {
	if (!tool || !object(args)) throw new RequestError(-32602, "Invalid tool or arguments.");
	const values: Record<string, string> = {};
	const keys = tool.inputSchema.required;
	if (Object.keys(args).some((key) => !keys.includes(key))) throw new RequestError(-32602, "Unexpected argument.");
	for (const key of keys) {
		const value = args[key];
		if (key === "confirm" && value === true) continue;
		if (key === "confirm" || typeof value !== "string" || !value.trim() || value.length > 512 || /\p{Cc}/u.test(value))
			throw new RequestError(-32602, "Invalid " + key);
		values[key] = value;
	}
	return values;
}

function requireScope(entries: Scope[], id: string) {
	const entry = entries.find((scope) => scope.id === id);
	if (!entry) throw new RequestError(-32002, "Scope unavailable.");
	return entry;
}

export async function openTools(root: string, grant: string, allowWrite: string[]) {
	async function readableScopes() {
		const entries = await scopes(root, true);
		const invalid = new Set(entries.filter((entry) => entry.error).map((entry) => entry.id));
		return entries.filter(
			(entry) => !invalid.has(entry.id) && !entry.ancestors?.some((parent) => invalid.has(parent.id)),
		);
	}
	const initial = await readableScopes();
	const authorized = subtree(initial, requireScope(initial, grant));
	const pins = new Map(authorized.map((item) => [item.id, item.revision]));
	if (authorized.some((item) => !inside(root, item.path)))
		throw new Error("Launch MCP from the selected project or use external storage.");
	if (allowWrite.some((id) => !pins.has(id)) || (allowWrite.length && !externalWorkspace(root)))
		throw new Error("Grant writes only to exact external scope keys.");
	const tools = allowWrite.length ? [...readTools, ...writes] : readTools;
	async function current() {
		const entries = await readableScopes();
		const selected = subtree(entries, requireScope(entries, grant));
		const valid = new Set(selected.filter((item) => pins.get(item.id) === item.revision).map((item) => item.id));
		return selected.filter(
			(item) =>
				valid.has(item.id) && !item.ancestors?.some((ancestor) => pins.has(ancestor.id) && !valid.has(ancestor.id)),
		);
	}
	function describe(item: Scope) {
		return {
			...describeScope(item),
			capabilities: { read: true, write: allowWrite.includes(item.id) && !item.sourceUnavailable },
		};
	}
	function open(item: Scope) {
		return new Core(item.path, { enableWatchers: false, workspaceRoot: root });
	}
	async function call(name: unknown, args: unknown, signal: AbortSignal) {
		const descriptor = tools.find((item) => item.name === name);
		const input = validate(descriptor, args);
		const entries = await current();
		signal.throwIfAborted();
		if (name === "scopes") return { scopes: entries.map(describe) };
		const scope = requireScope(entries, input.scope ?? "");
		if (name === "resolve_scope") return describe(scope);
		if (!descriptor?.annotations.readOnlyHint) {
			if (!describe(scope).capabilities.write) throw new RequestError(-32003, "Write access denied.");
			return withScopeLocks(root, [scope.id], async () => {
				const target = requireScope(await current(), scope.id);
				assertRevision("Scope", target.revision, input.scopeRevision);
				signal.throwIfAborted();
				const core = open(target);
				const title = input.title ?? "";
				const task =
					name === "create_task"
						? (await core.createTaskFromInput({ title }, false)).task
						: await core.updateTaskFromInput(input.id ?? "", { title, expectedRevision: input.revision }, false);
				return { scope: scope.id, task: taskRecord(task) };
			});
		}
		const selected = name === "records" ? [scope] : subtree(entries, scope);
		const result =
			name === "architecture"
				? await scopeMap(selected, signal)
				: await mapWorkspaceProjects(selected, async (item) => {
						signal.throwIfAborted();
						const core = open(item);
						if (name === "records") return { owner: item.id, ...(await records(core)) };
						const matches = await core.searchRecords({ query: input.query, limit: 50 }, { includeCrossBranch: false });
						return {
							owner: item.id,
							matches: matches.map((hit) => {
								const { id, title } =
									hit.type === "task" ? hit.task : hit.type === "decision" ? hit.decision : hit.document;
								return { id, title, type: hit.type };
							}),
						};
					});
		const latest = await current();
		if (selected.some((entry) => !latest.some((next) => next.id === entry.id))) throw new RecordChangedError("Scope");
		return { scope: scope.id, result };
	}
	async function resources() {
		return (await current()).map((item) => ({
			uri: "devkit://records/scope/" + (item.id === "." ? "@" : item.id),
			name: item.name ?? item.id,
			mimeType: "application/json",
			scope: item.id,
		}));
	}
	return { tools, call, resources };
}
