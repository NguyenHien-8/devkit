import { type Core, RecordRefusedError } from "../../../app/devkit.ts";
import { parseSearchTypes, runSearchQuery } from "../../records/services/project-list-queries.ts";
import { taskRow } from "../../tasks/api/task-rows.ts";
import { searchQueryForBrowser } from "../domain/search-filters.ts";

export function listOptions(params: URLSearchParams) {
	const entries = (...names: string[]) => names.flatMap((name) => params.getAll(name)).filter(Boolean);
	return {
		status: entries("status"),
		excludeStatus: entries("excludeStatus", "exclude-status", "excludeStatuses", "exclude-statuses"),
		priority: entries("priority"),
		labels: entries("label", "labels"),
	};
}

export function searchRoutes(core: Core, liveBoard: () => Promise<Response>) {
	async function handleSearch(req: Request): Promise<Response> {
		try {
			const params = new URL(req.url).searchParams;
			if (params.size === 1 && params.get("includeReadiness") === "true") return await liveBoard();
			const options = {
				...listOptions(params),
				type: [...params.getAll("type"), ...params.getAll("types")],
				taskType: params.getAll("taskType"),
				assignee: [...params.getAll("assignee"), ...params.getAll("assignees")],
				modifiedFile: [...params.getAll("modifiedFile"), ...params.getAll("modifiedFiles")],
				limit: params.get("limit") || undefined,
			};
			const types = parseSearchTypes(options);
			if (!types.length) return Response.json({ error: "type must be task, document, or decision" }, { status: 400 });
			const query = searchQueryForBrowser(options, await core.filesystem.loadConfig(), types);
			const results = await runSearchQuery(core, params.get("query") ?? undefined, query, {
				includeReadiness: params.get("includeReadiness") === "true",
				refreshCrossBranch: true,
			});
			return Response.json(
				results.map((result) => (result.type === "task" ? { ...result, task: taskRow(result.task) } : result)),
			);
		} catch (error) {
			if (error instanceof RecordRefusedError) return Response.json({ error: error.message }, { status: 400 });
			console.error("Error performing search:", error);
			return Response.json({ error: "Search failed" }, { status: 500 });
		}
	}

	return {
		"/api/search": {
			GET: async (req: Request) => await handleSearch(req),
		},
	};
}
