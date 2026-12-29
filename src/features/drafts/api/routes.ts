import type { Core } from "../../../app/devkit.ts";
import { isCreateLockError, isTaskLockError } from "../../../infrastructure/storage/record-locks.ts";
import { isAmbiguousIdError } from "../../../shared/entity-id.ts";
import { completionConflict } from "../../records/api/record-responses.ts";
import { taskRow } from "../../tasks/api/task-rows.ts";
import { TaskCompletionConflict } from "../../tasks/domain/task-completion.ts";

export function draftsRoutes(
	core: Core,
	broadcastDataUpdated: () => void,
	restore: (req: Request & { params: { id: string } }) => Promise<Response>,
	handleDeleteTask: (id: string) => Promise<Response>,
) {
	// Draft handlers
	async function handleListDrafts(req?: Request): Promise<Response> {
		try {
			const archived = req ? new URL(req.url).searchParams.get("archived") === "true" : false;
			const drafts = archived ? await core.filesystem.listArchivedDrafts() : await core.filesystem.listDrafts();
			return Response.json(drafts.map(taskRow));
		} catch (error) {
			console.error("Error listing drafts:", error);
			return Response.json([]);
		}
	}

	async function handlePromoteDraft(draftId: string, req: Request): Promise<Response> {
		try {
			const force = new URL(req.url).searchParams.get("force") === "true";
			const promoted = await core.promoteDraft(draftId, undefined, { force });
			if (!promoted) {
				return Response.json({ error: "Draft not found" }, { status: 404 });
			}
			broadcastDataUpdated();
			const { task: _task, ...report } = promoted;
			return Response.json({ success: true, ...report });
		} catch (error) {
			if (error instanceof TaskCompletionConflict) return completionConflict(error);
			console.error("Error promoting draft:", error);
			if (isCreateLockError(error) || isAmbiguousIdError(error) || isTaskLockError(error)) {
				return Response.json({ error: error.message }, { status: 409 });
			}
			return Response.json({ error: "Failed to promote draft" }, { status: 500 });
		}
	}

	return {
		"/api/drafts": {
			GET: async (req: Request) => await handleListDrafts(req),
		},
		"/api/drafts/:id/promote": {
			POST: async (req: Request & { params: { id: string } }) => await handlePromoteDraft(req.params.id, req),
		},
		"/api/drafts/:id/restore": {
			POST: restore,
		},
		"/api/drafts/:id/delete": {
			POST: async (req: Request & { params: { id: string } }) => await handleDeleteTask(req.params.id),
		},
	};
}
