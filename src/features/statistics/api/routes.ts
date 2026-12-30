import type { Core } from "../../../app/devkit.ts";
import type { ContentStore } from "../../../infrastructure/cache/content-store.ts";
import { parseStatisticsWindowParam } from "../domain/statistics.ts";
import { loadSingleProjectStatistics } from "../services/statistics-loader.ts";

export function statisticsRoutes(
	core: Core,
	projectId: string | undefined,
	servicesInitialized: () => boolean,
	getContentStoreInstance: () => Promise<ContentStore>,
) {
	async function handleGetStatistics(req?: Request): Promise<Response> {
		try {
			const rawDays = req ? new URL(req.url).searchParams.get("days") : null;
			const windowDays = parseStatisticsWindowParam(rawDays);
			if (windowDays === "invalid") {
				return Response.json(
					{ error: 'Invalid days parameter. Provide a positive integer (1-3650) or "all".' },
					{ status: 400 },
				);
			}

			const servicesWereReady = servicesInitialized();
			const store = await getContentStoreInstance();
			const currentConfig = await core.fs.loadConfig();
			await store.ensureConfigWatcher();
			if (servicesWereReady) await core.refreshTasksForTaskRead();
			const statistics = await loadSingleProjectStatistics(core, {
				projectId,
				windowDays,
				corpus: store.getTaskCorpusSnapshot(),
				currentConfig,
			});

			return Response.json(statistics);
		} catch (error) {
			console.error("Error getting statistics:", error);
			return Response.json({ error: "Failed to get statistics" }, { status: 500 });
		}
	}

	return {
		"/api/statistics": {
			GET: async (req: Request) => await handleGetStatistics(req),
		},
	};
}
