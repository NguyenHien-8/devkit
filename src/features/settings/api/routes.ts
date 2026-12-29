import type { Core } from "../../../app/devkit.ts";
import { getValidStatuses } from "../../../shared/status.ts";
import { applyBrowserConfigUpdates } from "../domain/config-schema.ts";

export function settingsRoutes(core: Core) {
	async function handleGetStatuses(): Promise<Response> {
		const statuses = await getValidStatuses(core);
		return Response.json(statuses);
	}

	async function handleGetConfig(): Promise<Response> {
		try {
			const config = await core.filesystem.loadConfig();
			if (!config) {
				return Response.json({ error: "Configuration not found" }, { status: 404 });
			}
			return Response.json(config);
		} catch (error) {
			console.error("Error loading config:", error);
			return Response.json({ error: "Failed to load configuration" }, { status: 500 });
		}
	}

	async function handleUpdateConfig(req: Request): Promise<Response> {
		try {
			const input = await req.json();
			if (!input || typeof input !== "object" || Array.isArray(input)) {
				return Response.json({ error: "Invalid configuration" }, { status: 400 });
			}
			core.filesystem.invalidateConfigCache();
			const currentConfig = await core.filesystem.loadConfig();
			if (!currentConfig) return Response.json({ error: "Configuration not found" }, { status: 404 });

			const applied = applyBrowserConfigUpdates(currentConfig, input);
			if (!applied.ok) {
				return Response.json({ error: applied.error }, { status: 400 });
			}

			await core.filesystem.saveConfig(applied.next);
			return Response.json(applied.next);
		} catch (error) {
			console.error("Error updating config:", error);
			return Response.json({ error: "Failed to update configuration" }, { status: 500 });
		}
	}

	return {
		"/api/statuses": {
			GET: async () => await handleGetStatuses(),
		},
		"/api/config": {
			GET: async () => await handleGetConfig(),
			PUT: async (req: Request) => await handleUpdateConfig(req),
		},
	};
}
