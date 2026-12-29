import type { Core } from "../../../app/devkit.ts";
import { readMovedState } from "../../records/api/record-responses.ts";
import { parseDueDatePayload } from "../../tasks/domain/task-lifecycle.ts";
import { MilestoneHandlers, MilestoneOperationError } from "../services/milestones.ts";

export function milestonesRoutes(core: Core, broadcastDataUpdated: () => void) {
	/** The projects a milestone is linked to, or undefined when the request does not change them. */
	function parseLinkedProjects(value: unknown): string[] | undefined {
		if (value === undefined) return undefined;
		if (Array.isArray(value) && value.every((project) => typeof project === "string" && project.trim())) return value;
		throw new MilestoneOperationError("linkedProjects must be a list of projects.", "VALIDATION_ERROR");
	}

	// Milestone handlers
	async function readOptionalJsonBody(req: Request): Promise<Record<string, unknown>> {
		const text = await req.text();
		if (!text.trim()) {
			return {};
		}

		let body: unknown;
		try {
			body = JSON.parse(text);
		} catch {
			throw new MilestoneOperationError("Request body must be valid JSON.", "VALIDATION_ERROR");
		}

		if (!body || typeof body !== "object" || Array.isArray(body)) {
			throw new MilestoneOperationError("Request body must be a JSON object.", "VALIDATION_ERROR");
		}

		return body as Record<string, unknown>;
	}

	function milestoneMutationErrorResponse(error: unknown, context: string): Response {
		const status =
			error instanceof MilestoneOperationError
				? error.code === "NOT_FOUND"
					? 404
					: error.code === "VALIDATION_ERROR"
						? 400
						: 500
				: 500;
		const message = error instanceof Error ? error.message : context;
		if (status === 500) {
			console.error(context, error);
		}
		return Response.json(
			{ error: message, code: error instanceof MilestoneOperationError ? error.code : "INTERNAL_ERROR" },
			{ status },
		);
	}

	async function handleListMilestones(): Promise<Response> {
		try {
			const milestones = await core.filesystem.listMilestones();
			return Response.json(milestones);
		} catch (error) {
			console.error("Error listing milestones:", error);
			return Response.json([]);
		}
	}

	async function handleListArchivedMilestones(): Promise<Response> {
		try {
			const milestones = await core.filesystem.listArchivedMilestones();
			return Response.json(milestones);
		} catch (error) {
			console.error("Error listing archived milestones:", error);
			return Response.json([]);
		}
	}

	async function handleGetMilestone(milestoneId: string): Promise<Response> {
		try {
			const milestone = await core.filesystem.loadMilestone(milestoneId);
			if (!milestone) {
				return Response.json({ error: "Milestone not found" }, { status: 404 });
			}
			return Response.json(milestone);
		} catch (error) {
			console.error("Error loading milestone:", error);
			return Response.json({ error: "Milestone not found" }, { status: 404 });
		}
	}

	async function handleCreateMilestone(req: Request): Promise<Response> {
		try {
			const body = (await req.json()) as {
				title?: string;
				description?: string;
				dueDate?: unknown;
				linkedProjects?: unknown;
			};
			const title = body.title?.trim();

			if (!title) {
				return Response.json({ error: "Milestone title is required" }, { status: 400 });
			}
			const dueDate = parseDueDatePayload(body.dueDate, false);
			if (!dueDate.ok) return Response.json({ error: dueDate.error }, { status: 400 });

			const result = await new MilestoneHandlers(core).addMilestone({
				name: title,
				description: body.description,
				dueDate: dueDate.value ?? undefined,
				linkProjects: parseLinkedProjects(body.linkedProjects),
			});
			broadcastDataUpdated();
			return Response.json(result.milestone, { status: 201 });
		} catch (error) {
			if (error instanceof MilestoneOperationError && error.reason === "alias-conflict") {
				return Response.json({ error: "A milestone with this title or ID already exists" }, { status: 400 });
			}
			return milestoneMutationErrorResponse(error, "Error creating milestone");
		}
	}

	async function handleUpdateMilestone(req: Request, milestoneId: string): Promise<Response> {
		try {
			const body = await readOptionalJsonBody(req);
			const title = typeof body.title === "string" ? body.title.trim() : "";
			const updateTasks = typeof body.updateTasks === "boolean" ? body.updateTasks : true;
			const dueDate = parseDueDatePayload(body.dueDate, true);
			if (!dueDate.ok) return Response.json({ error: dueDate.error }, { status: 400 });

			if (!title) {
				return Response.json({ error: "Milestone title is required" }, { status: 400 });
			}

			const result = await new MilestoneHandlers(core).editMilestone({
				from: milestoneId,
				to: title,
				updateTasks,
				dueDate: "dueDate" in body ? (dueDate.value ?? null) : undefined,
				linkedProjects: parseLinkedProjects(body.linkedProjects),
			});
			broadcastDataUpdated();
			return Response.json({
				success: true,
				milestone: result.milestone,
				updatedTaskIds: result.updatedTaskIds,
				message: result.message,
			});
		} catch (error) {
			return milestoneMutationErrorResponse(error, "Error updating milestone");
		}
	}

	async function handleRemoveMilestone(req: Request, milestoneId: string): Promise<Response> {
		try {
			const body = await readOptionalJsonBody(req);
			const rawTaskHandling = body.taskHandling;
			const taskHandling =
				rawTaskHandling === undefined
					? "clear"
					: rawTaskHandling === "clear" || rawTaskHandling === "keep" || rawTaskHandling === "reassign"
						? rawTaskHandling
						: null;
			const reassignTo = typeof body.reassignTo === "string" ? body.reassignTo : undefined;

			if (!taskHandling) {
				return Response.json({ error: "taskHandling must be clear, keep, or reassign" }, { status: 400 });
			}

			const result = await new MilestoneHandlers(core).removeMilestone({
				name: milestoneId,
				taskHandling,
				reassignTo,
			});
			broadcastDataUpdated();
			return Response.json({
				success: true,
				milestone: result.milestone,
				updatedTaskIds: result.updatedTaskIds,
				message: result.message,
			});
		} catch (error) {
			return milestoneMutationErrorResponse(error, "Error removing milestone");
		}
	}

	async function changeMilestoneArchiveState(milestoneId: string, action: "archive" | "restore"): Promise<Response> {
		try {
			const handlers = new MilestoneHandlers(core);
			const result = await handlers[action === "archive" ? "archiveMilestone" : "restoreMilestone"]({
				name: milestoneId,
			});
			broadcastDataUpdated();
			return Response.json({ success: true, milestone: result.milestone, message: result.message });
		} catch (error) {
			return milestoneMutationErrorResponse(
				error,
				action === "archive" ? "Error archiving milestone" : "Error restoring milestone",
			);
		}
	}

	async function handleDeleteMilestone(milestoneId: string): Promise<Response> {
		try {
			const { milestone, message, cleanedRecordIds, notCleaned } = await new MilestoneHandlers(core).deleteMilestone({
				name: milestoneId,
			});
			broadcastDataUpdated();
			return Response.json({ success: true, milestone, message, cleanedRecordIds, notCleaned });
		} catch (error) {
			// The milestone is gone even though a later step failed, so clients must reload.
			if (readMovedState(error, "deleteState")) broadcastDataUpdated();
			return milestoneMutationErrorResponse(error, "Error deleting milestone");
		}
	}

	return {
		"/api/milestones": {
			GET: async () => await handleListMilestones(),
			POST: async (req: Request) => await handleCreateMilestone(req),
		},
		"/api/milestones/archived": {
			GET: async () => await handleListArchivedMilestones(),
		},
		"/api/milestones/:id": {
			GET: async (req: Request & { params: { id: string } }) => await handleGetMilestone(req.params.id),
			PUT: async (req: Request & { params: { id: string } }) => await handleUpdateMilestone(req, req.params.id),
			DELETE: async (req: Request & { params: { id: string } }) => await handleRemoveMilestone(req, req.params.id),
		},
		"/api/milestones/:id/archive": {
			POST: async (req: Request & { params: { id: string } }) =>
				await changeMilestoneArchiveState(req.params.id, "archive"),
		},
		"/api/milestones/:id/restore": {
			POST: async (req: Request & { params: { id: string } }) =>
				await changeMilestoneArchiveState(req.params.id, "restore"),
		},
		"/api/milestones/:id/delete": {
			POST: async (req: Request & { params: { id: string } }) => await handleDeleteMilestone(req.params.id),
		},
	};
}
