import { printJson, statisticsJson } from "../../../app/cli/json-output.ts";
import type { ReadOutputMode } from "../../../app/cli/read-output-mode.ts";
import { Core } from "../../../app/devkit.ts";
import { createLoadingScreen } from "../../../shared/tui/loading.ts";
import {
	parseStatisticsSectionsParam,
	parseStatisticsWindowParam,
	type StatisticsSection,
} from "../domain/statistics.ts";
import { loadSingleProjectStatistics, loadWorkspaceStatistics } from "../services/statistics-loader.ts";
import { formatStatisticsPlainText } from "./statistics-plain-text.ts";

export interface RunStatisticsCommandOptions {
	kind: "project" | "workspace";
	root: string;
	outputMode: ReadOutputMode;
	windowDays?: number | null;
	sections?: readonly StatisticsSection[] | null;
	maxCount?: number;
	skip?: number;
}

export function parseStatisticsWindowDays(raw: unknown): number | null | "invalid" {
	return parseStatisticsWindowParam(raw);
}

export function parseStatisticsSections(raw: unknown): StatisticsSection[] | null | "invalid" {
	return parseStatisticsSectionsParam(raw);
}

export async function runStatisticsCommand(options: RunStatisticsCommandOptions): Promise<void> {
	const loadingScreen =
		options.outputMode === "interactive"
			? await createLoadingScreen(
					options.kind === "workspace" ? "Loading workspace statistics" : "Loading project statistics",
				)
			: null;

	try {
		const progressCallback = loadingScreen ? (msg: string) => loadingScreen.update(msg) : undefined;
		const snapshot =
			options.kind === "workspace"
				? await loadWorkspaceStatistics(process.env.DEVKIT_SUPERPROJECT_ROOT ?? options.root, {
						scopeSelector: process.env.DEVKIT_ACTIVE_SUBPROJECT,
						windowDays: options.windowDays,
						progressCallback,
					})
				: await loadSingleProjectStatistics(new Core(options.root), {
						windowDays: options.windowDays,
						progressCallback,
					});

		await loadingScreen?.close();

		if (options.outputMode === "json") {
			printJson(
				statisticsJson(snapshot, {
					sections: options.sections,
					maxCount: options.maxCount,
					skip: options.skip,
				}),
			);
			return;
		}
		if (options.outputMode === "plain") {
			process.stdout.write(
				formatStatisticsPlainText(snapshot, {
					sections: options.sections,
					maxCount: options.maxCount,
					skip: options.skip,
				}),
			);
			return;
		}

		const { runDevKitTuiShell } = await import("../../../app/tui/app-shell.ts");
		await runDevKitTuiShell({
			core: new Core(options.root),
			workspaceRoot: options.kind === "workspace" ? options.root : undefined,
			initialTab: "statistics",
			initialStatisticsSnapshot: snapshot,
			initialStatisticsWindowDays: options.windowDays,
		});
	} catch (error) {
		await loadingScreen?.close();
		throw error;
	}
}
