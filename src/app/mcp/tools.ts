import { ProtocolError, ResourceNotFoundError } from "@modelcontextprotocol/server";
import { externalWorkspace, inside, scopeWorkspace } from "../../../shared/external-storage.ts";
import { scopeMap } from "../../features/architecture/services/scope-map.ts";
import { qualityQuery } from "../../features/code-quality/services/dashboard.ts";
import { documentSelector } from "../../features/documents/domain/document-id.ts";
import { MilestoneHandlers } from "../../features/milestones/services/milestones.ts";
import { fields, type PlanKind } from "../../features/planning/domain/records.ts";
import {
	inspectPlan,
	listPlans,
	milestonePlan,
	mutatePlan,
	type PlanAction,
} from "../../features/planning/services/planning.ts";
import { taskRevision } from "../../features/tasks/domain/task-fields.ts";
import type { Task } from "../../features/tasks/types/tasks.ts";
import { withScopeLocks } from "../../features/workspaces/services/external.ts";
import { describeScope, type Scope, scopes, subtree } from "../../features/workspaces/services/scopes.ts";
import { taskWithDetails } from "../../infrastructure/markdown/task-body.ts";
import { mapWorkspaceProjects } from "../../infrastructure/storage/workspace.ts";
import { assertRevision, RecordChangedError } from "../../shared/revision.ts";
import { Core } from "../devkit.ts";

const kinds = ["task", "draft", "document", "decision", "milestone", "roadmap", "specification"];
const bodyFields = ["description", "implementationPlan", "appendNotes", "finalSummary"];
function planningField(key: string) {
	return key === "scope" ? "scopeText" : key;
}
const planningText = [
	"evidence",
	"outcome",
	"releaseGoal",
	...[...fields.roadmap, ...fields.specification].map(planningField),
];
const managementFields = ["status", "priority", "labelAdd", "assignee", "checkAc", "checkDod", "addAc", ...bodyFields];
const page = ["limit", "offset"];
function schema(key: string): {
	type: string;
	const?: boolean;
	enum?: string[];
	minimum?: number;
	maximum?: number;
	minLength?: number;
	maxLength?: number;
} {
	if (key === "confirm") return { type: "boolean", const: true };
	if (key === "aggregate") return { type: "boolean" };
	if (key === "type") return { type: "string", enum: kinds };
	if (key === "offset" || key === "ownerOffset") return { type: "integer", minimum: 0, maximum: 1000000 };
	if (key === "limit" || key === "checkAc" || key === "checkDod")
		return { type: "integer", minimum: 1, maximum: key === "limit" ? 100 : 100000 };
	return {
		type: "string",
		minLength: 1,
		maxLength: bodyFields.includes(key) || planningText.includes(key) ? 16384 : 512,
	};
}
function tool(name: string, description: string, required: string[], optional: string[] = [], write = false) {
	const properties = Object.fromEntries([...required, ...optional].map((key) => [key, schema(key)]));
	return {
		name,
		description,
		inputSchema: { type: "object" as const, properties, required, additionalProperties: false },
		annotations: { readOnlyHint: !write, openWorldHint: false },
	};
}
const readTools = [
	tool("scopes", "List authorized scopes, keys and revisions.", [], page),
	tool("resolve_scope", "Resolve one exact owner and its capabilities.", ["scope"]),
	tool(
		"records",
		"Read one owner's records. Set aggregate for its subtree. Page each owner with offset and limit, and groups of owners with ownerOffset.",
		["scope"],
		[...page, "ownerOffset", "type", "aggregate", "status", "label", "query"],
	),
	tool("get_record", "Read exactly one record by owner key, type and exact ID or document selector.", [
		"scope",
		"type",
		"id",
	]),
	tool(
		"search",
		"Search descendants by owner. Page each owner separately.",
		["scope", "query"],
		[...page, "ownerOffset", "aggregate", "type"],
	),
	tool(
		"quality_query",
		"Read saved quality data for one repository. Optional query is a JSON object of dashboard filters.",
		["scope"],
		["query"],
	),
	tool("architecture", "Read saved C4 and dependency evidence without scanning.", ["scope"]),
];
const writes = [
	tool("create_task", "Create a task after confirmation.", ["scope", "scopeRevision", "title", "confirm"], [], true),
	tool(
		"edit_task",
		"Change one task title.",
		["scope", "scopeRevision", "id", "revision", "title", "confirm"],
		[],
		true,
	),
];
const confirmation = ["scope", "scopeRevision", "confirm"];
const editing = [...confirmation, "id", "revision"];
const planningWrites = [
	tool(
		"create_milestone",
		"Create an owner-local milestone.",
		[...confirmation, "title"],
		["description", "roadmap", "outcome", "releaseGoal"],
		true,
	),
	tool(
		"edit_milestone",
		"Update planning metadata. Use - as roadmap to detach.",
		editing,
		["roadmap", "outcome", "releaseGoal"],
		true,
	),
	...(["roadmap", "specification"] as const).flatMap((kind) => {
		const attributes = [
			"description",
			...fields[kind].map(planningField),
			...(kind === "specification" ? ["milestone", "addRef", "removeRef"] : []),
		];
		return [
			tool(`create_${kind}`, `Create a ${kind} in the selected owner.`, [...confirmation, "title"], attributes, true),
			tool(`edit_${kind}`, `Edit one ${kind}. Use - for milestone to detach.`, editing, ["title", ...attributes], true),
			...["archive", "restore"].map((action) =>
				tool(`${action}_${kind}`, `${action} one ${kind} without cascading.`, editing, [], true),
			),
		];
	}),
	tool(
		"verify_specification",
		"Record explicit evidence against the work basis returned by get_record.",
		[...editing, "basis", "evidence"],
		[],
		true,
	),
];
const manage = tool(
	"manage_task",
	"Update one active task using current revisions. checkAc and checkDod are one-based. assignee replaces the assignment. Status hooks cannot run.",
	["scope", "scopeRevision", "id", "revision", "confirm"],
	managementFields,
	true,
);

function taskRecord(row: Task) {
	const task = taskWithDetails(row);
	const {
		id,
		title,
		description,
		status,
		labels,
		assignee,
		implementationPlan,
		implementationNotes,
		finalSummary,
		priority,
		dependencies,
		acceptanceCriteriaItems,
		definitionOfDoneItems,
		dueDate,
		milestone,
		specification,
	} = task;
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
		priority,
		dependencies,
		acceptanceCriteriaItems,
		definitionOfDoneItems,
		dueDate,
		milestone,
		specification,
		revision: taskRevision(task),
	};
}

function object(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

function validate(tool: ReturnType<typeof readTools.at>, args: unknown) {
	if (!tool || !object(args)) throw new ProtocolError(-32602, "Invalid tool or arguments.");
	const { properties, required } = tool.inputSchema;
	if (required.some((k) => !Object.hasOwn(args, k))) throw new ProtocolError(-32602, "Missing argument.");
	const values: Record<string, string> = {};
	for (const [key, value] of Object.entries(args)) {
		const field = properties[key];
		if (!Object.hasOwn(properties, key) || !field) throw new ProtocolError(-32602, "Unexpected argument.");
		const valid =
			field.type === "boolean"
				? typeof value === "boolean" && (key !== "confirm" || value === true)
				: field.type === "integer"
					? typeof value === "number" &&
						Number.isSafeInteger(value) &&
						value >= (field.minimum ?? 0) &&
						value <= (field.maximum ?? 0)
					: typeof value === "string" &&
						value.trim() &&
						value.length <= (field.maxLength ?? 512) &&
						(!field.enum || field.enum.includes(value)) &&
						!/\p{Cc}/u.test(
							bodyFields.includes(key) || planningText.includes(key) ? value.replace(/[\r\n\t]/g, "") : value,
						);
		if (!valid) throw new ProtocolError(-32602, `Invalid ${key}`);
		values[key] = String(value);
	}
	if (
		tool.name === manage.name &&
		![...managementFields, "specification", "addDependency", "removeDependency"].some((k) => values[k] !== undefined)
	)
		throw new ProtocolError(-32602, "Choose a task change.");
	return values;
}

function taskChanges(input: Record<string, string>) {
	if (input.status?.trim().toLowerCase() === "draft") throw new ProtocolError(-32602, "Use a workflow status.");
	return {
		status: input.status,
		priority: input.priority,
		description: input.description,
		implementationPlan: input.implementationPlan,
		finalSummary: input.finalSummary,
		appendImplementationNotes: input.appendNotes ? [input.appendNotes] : undefined,
		addLabels: input.labelAdd ? [input.labelAdd] : undefined,
		assignee: input.assignee ? [input.assignee] : undefined,
		checkAcceptanceCriteria: input.checkAc ? [Number(input.checkAc)] : undefined,
		checkDefinitionOfDone: input.checkDod ? [Number(input.checkDod)] : undefined,
		addAcceptanceCriteria: input.addAc ? [input.addAc] : undefined,
		workspaceMove: {},
		specification: input.specification === "-" ? null : input.specification,
		addDependencies: input.addDependency ? [input.addDependency] : undefined,
		removeDependencies: input.removeDependency ? [input.removeDependency] : undefined,
	};
}

function paginate<T>(rows: T[], input: Record<string, string>) {
	const start = Number(input.offset ?? 0);
	const end = start + Number(input.limit ?? 50);
	return { items: rows.slice(start, end), nextOffset: end < rows.length ? end : undefined };
}

async function records(core: Core, input: Record<string, string>, signal: AbortSignal) {
	const wanted = (type: string) => !input.type || input.type === type;
	const planningType = input.type === "roadmap" || input.type === "specification" ? input.type : undefined;
	if (input.id && planningType) {
		const detail = await inspectPlan(core, planningType, input.id);
		return { type: planningType, ...detail };
	}
	if (input.id && input.type === "milestone") return { type: input.type, ...(await milestonePlan(core, input.id)) };
	const roadmaps = wanted("roadmap") ? await listPlans(core, "roadmap", { query: input.query }) : [];
	const specifications = wanted("specification") ? await listPlans(core, "specification", { query: input.query }) : [];
	const tasks = wanted("task") ? await core.loadWorkingCopyTasks() : [];
	signal.throwIfAborted();
	const drafts = wanted("draft") ? await core.fs.listDrafts() : [];
	const documents = wanted("document")
		? (await core.listDocuments()).map((doc) => ({
				id: documentSelector(doc),
				title: doc.title,
				content: doc.rawContent,
			}))
		: [];
	signal.throwIfAborted();
	const decisions = wanted("decision")
		? (await core.listDecisions()).map(({ id, title, rawContent }) => ({ id, title, content: rawContent }))
		: [];
	const milestones = wanted("milestone")
		? (await core.fs.listMilestones()).map(
				({ id, title, description, dueDate, revision, roadmap, outcome, releaseGoal }) => ({
					revision,
					roadmap,
					outcome,
					releaseGoal,
					id,
					title,
					description,
					dueDate,
				}),
			)
		: [];
	const all = [...tasks, ...drafts, ...documents, ...decisions, ...milestones, ...roadmaps, ...specifications];
	if (input.id) {
		const exact = all.filter((row) => row.id === input.id);
		if (exact.length > 1) throw new ProtocolError(-32002, "Record not found or ambiguous.");
		const row = exact[0];
		if (!row) throw new ProtocolError(-32002, "Record not found.");
		return { type: input.type, record: "assignee" in row ? taskRecord(row) : row };
	}
	const matches = all.filter(
		(row) =>
			(!input.status || ("status" in row && row.status === input.status)) &&
			(!input.label || ("labels" in row && row.labels.includes(input.label))) &&
			(!input.query ||
				("kind" in row && "claims" in row) ||
				`${row.id} ${row.title}`.toLowerCase().includes(input.query.toLowerCase())),
	);
	const { items, nextOffset } = paginate(matches, input);
	const selected = new Set(items);
	return {
		tasks: tasks.filter((t) => selected.has(t)).map(taskRecord),
		drafts: drafts.filter((t) => selected.has(t)).map(taskRecord),
		documents: documents.filter((t) => selected.has(t)),
		decisions: decisions.filter((t) => selected.has(t)),
		milestones: milestones.filter((t) => selected.has(t)),
		roadmaps: roadmaps.filter((t) => selected.has(t)),
		specifications: specifications.filter((t) => selected.has(t)),
		nextOffset,
	};
}

function requireScope(entries: Scope[], id: string) {
	const entry = entries.find((scope) => scope.id === id);
	if (!entry) throw new ProtocolError(-32002, "Scope unavailable.");
	return entry;
}

export async function openTools(
	root: string,
	grant: string,
	allowWrite: string[],
	manageTasks = false,
	planning = false,
) {
	async function readableScopes() {
		const entries = await scopes(root, true);
		const invalid = new Set(entries.filter((entry) => entry.error).map((entry) => entry.id));
		return entries.filter(
			(entry) => !invalid.has(entry.id) && !entry.ancestors?.some((parent) => invalid.has(parent.id)),
		);
	}
	const initial = await readableScopes();
	const key = grant === "." ? (initial[0]?.id ?? ".") : grant;
	const authorized = subtree(initial, requireScope(initial, key));
	const writeKeys = new Set(allowWrite);
	const pins = new Map(authorized.map((item) => [item.id, item.revision]));
	if (authorized.some((item) => !inside(root, item.path) && !scopeWorkspace(root)))
		throw new Error("Launch MCP from the selected project or use external storage.");
	if (allowWrite.some((id) => !pins.has(id)) || (allowWrite.length && !externalWorkspace(root)))
		throw new Error("Grant writes only to exact external scope keys.");
	if (manageTasks && !allowWrite.length) throw new Error("Grant exact write keys before enabling task management.");
	if (planning && !allowWrite.length) throw new Error("Grant exact write keys before enabling planning.");
	const taskTool =
		manageTasks && planning
			? tool(
					manage.name,
					`${manage.description} Use - to unlink a specification.`,
					manage.inputSchema.required,
					[...managementFields, "specification", "addDependency", "removeDependency"],
					true,
				)
			: manage;
	const tools = allowWrite.length
		? [...readTools, ...writes, ...(manageTasks ? [taskTool] : []), ...(planning ? planningWrites : [])]
		: readTools;
	async function current() {
		const entries = await readableScopes();
		const target = entries.find((item) => item.id === key);
		if (!target) return [];
		const selected = subtree(entries, target);
		const valid = new Set(selected.filter((item) => pins.get(item.id) === item.revision).map((item) => item.id));
		if (!valid.has(key)) return [];
		const visible = selected.filter(
			(item) =>
				valid.has(item.id) && !item.ancestors?.some((ancestor) => pins.has(ancestor.id) && !valid.has(ancestor.id)),
		);
		const ids = new Set(visible.map((item) => item.id));
		return visible.map(
			(item): Scope => ({
				...item,
				children: item.children?.filter((id) => ids.has(id)),
				parentId: ids.has(item.parentId ?? "") ? item.parentId : undefined,
				treePath: item.treePath
					?.split("/")
					.filter((id) => ids.has(id))
					.join("/"),
				ancestors: item.ancestors?.filter((parent) => ids.has(parent.id)),
			}),
		);
	}
	function writable(item: Scope) {
		return writeKeys.has(item.id) && !item.sourceUnavailable;
	}
	async function listTools() {
		return (await current()).some(writable) ? tools : readTools;
	}
	function describe(item: Scope) {
		return {
			...describeScope(item),
			capabilities: {
				read: true,
				write: writable(item),
				manageTasks: manageTasks && writable(item),
				...(planning && { planning: writable(item) }),
			},
		};
	}
	function open(item: Scope) {
		return new Core(item.path, { enableWatchers: false, workspaceRoot: root });
	}
	async function call(name: unknown, args: unknown, signal: AbortSignal) {
		signal.throwIfAborted();
		const descriptor = tools.find((item) => item.name === name);
		const input = validate(descriptor, args);
		const entries = await current();
		signal.throwIfAborted();
		if (name === "scopes") {
			const { items, nextOffset } = paginate(entries, input);
			return { scopes: items.map(describe), nextOffset };
		}
		const scope = requireScope(entries, input.scope ?? "");
		if (name === "quality_query") {
			try {
				const result = await qualityQuery(open(scope), JSON.parse(input.query ?? "{}"), signal);
				const after = requireScope(await current(), scope.id);
				if (after.revision !== scope.revision) throw Error();
				return result;
			} catch {
				signal.throwIfAborted();
				throw new ProtocolError(-32602, "Invalid or unavailable repository quality query.");
			}
		}
		if (name === "resolve_scope") return describe(scope);
		if (!descriptor) throw new ProtocolError(-32602, "Invalid tool.");
		if (!descriptor.annotations.readOnlyHint) {
			if (!writable(scope)) throw new ProtocolError(-32003, "Write access denied.");
			return withScopeLocks(
				root,
				[scope.id],
				async (): Promise<
					{ scope: string; task: ReturnType<typeof taskRecord> } | { scope: string; record: object }
				> => {
					const target = requireScope(await current(), scope.id);
					if (!writable(target)) throw new ProtocolError(-32003, "Write access denied.");
					assertRevision("Scope", target.revision, input.scopeRevision);
					signal.throwIfAborted();
					const core = open(target);
					const title = input.title ?? "";
					if (planningWrites.includes(descriptor)) {
						if (name === "create_milestone") {
							const { milestone } = await new MilestoneHandlers(core).addMilestone(
								{
									name: title,
									description: input.description,
									roadmap: input.roadmap,
									outcome: input.outcome,
									releaseGoal: input.releaseGoal,
								},
								signal,
							);
							return { scope: scope.id, record: milestone };
						}
						if (name === "edit_milestone")
							return {
								scope: scope.id,
								...(await milestonePlan(
									core,
									input.id ?? "",
									{ ...input, roadmap: input.roadmap === "-" ? null : input.roadmap },
									signal,
								)),
							};
						const [action, kind] = descriptor.name.split("_") as [PlanAction, PlanKind];
						const record = await mutatePlan(
							core,
							kind,
							action,
							input.id,
							{
								...input,
								scope: input.scopeText,
								parent: input.milestone === "-" ? null : input.milestone,
								addReferences: input.addRef ? [input.addRef] : undefined,
								removeReferences: input.removeRef ? [input.removeRef] : undefined,
							},
							signal,
						);
						return { scope: scope.id, record };
					}
					if (name === "manage_task" && !(await core.loadWorkingCopyTasks()).some((row) => row.id === input.id))
						throw new ProtocolError(-32002, "Use an exact task ID.");
					signal.throwIfAborted();
					const task =
						name === "create_task"
							? (await core.createTaskFromInput({ title }, false)).task
							: await core.updateTaskFromInput(
									input.id ?? "",
									{ ...(name === "manage_task" ? taskChanges(input) : { title }), expectedRevision: input.revision },
									false,
								);
					return { scope: scope.id, task: taskRecord(task) };
				},
				signal,
			);
		}
		return read(entries, scope, name, input, signal);
	}
	async function read(
		entries: Scope[],
		scope: Scope,
		name: unknown,
		input: Record<string, string>,
		signal: AbortSignal,
	) {
		const all =
			name === "get_record" || (name === "records" ? input.aggregate !== "true" : input.aggregate === "false")
				? [scope]
				: subtree(entries, scope);
		const start = Number(input.ownerOffset ?? 0);
		const selected = name === "architecture" ? all : all.slice(start, start + 20);
		if (
			name === "search" &&
			input.type &&
			!["task", "decision", "document", "roadmap", "specification"].includes(input.type)
		)
			throw new ProtocolError(-32602, "Use records for drafts or milestones.");
		const result =
			name === "architecture"
				? await scopeMap(selected, signal)
				: await mapWorkspaceProjects(selected, async (item) => {
						signal.throwIfAborted();
						const core = open(item);
						if (name !== "search") return { owner: item.id, ...(await records(core, input, signal)) };
						const type = input.type;
						if (type === "roadmap" || type === "specification") {
							const { items, nextOffset } = paginate(await listPlans(core, type, { query: input.query }), input);
							return { owner: item.id, nextOffset, matches: items.map(({ id, title }) => ({ type, id, title })) };
						}
						const { items: matches, nextOffset } = paginate(
							await core.searchRecords(
								{
									query: input.query,
									types: type === "task" || type === "document" || type === "decision" ? [type] : undefined,
									limit: Number(input.offset ?? 0) + Number(input.limit ?? 50) + 1,
								},
								{ includeCrossBranch: false },
							),
							input,
						);
						return {
							owner: item.id,
							nextOffset,
							matches: matches.map((hit) => {
								if (hit.type === "document")
									return { id: documentSelector(hit.document), title: hit.document.title, type: hit.type };
								const { id, title } = hit.type === "task" ? hit.task : hit.decision;
								return { id, title, type: hit.type };
							}),
						};
					});
		signal.throwIfAborted();
		const latest = await current();
		signal.throwIfAborted();
		if (selected.some((entry) => !latest.some((next) => next.id === entry.id))) throw new RecordChangedError("Scope");
		return {
			scope: scope.id,
			result,
			nextOwnerOffset: start + selected.length < all.length ? start + selected.length : undefined,
		};
	}
	async function resources() {
		return (await current()).map((item) => ({
			uri: resourceUri(item),
			name: item.name ?? item.id,
			mimeType: "application/json",
			scope: item.id,
		}));
	}
	function resourceUri(item: Scope) {
		return `devkit://records/scope/${item.id === "." ? "@" : item.id}`;
	}
	async function readResource(uri: string, signal: AbortSignal) {
		signal.throwIfAborted();
		const entries = await current();
		const scope = entries.find((item) => resourceUri(item) === uri);
		if (!scope) throw new ResourceNotFoundError(uri, "Unknown resource.");
		return read(entries, scope, "records", { scope: scope.id }, signal);
	}
	return { listTools, call, resources, readResource };
}
