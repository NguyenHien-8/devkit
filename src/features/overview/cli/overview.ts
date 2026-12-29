import type { Command } from "commander";
import { hasInteractiveTTY, reportCommandFailure } from "../../../app/cli/options.ts";
import { requireProjectRoot, requireRuntimeCwd } from "../../../app/cli/project.ts";
import { Core } from "../../../app/index.ts";
import { findDevKitContext } from "../../../infrastructure/storage/find-devkit-root.ts";
export function registerOverviewCommands(program: Command) {
	// Overview command for homepage
	program
		.command("overview")
		.description("display interactive project overview TUI (use 'devkit statistics' for --plain or --json)")
		.action(async () => {
			try {
				const initialContext = await findDevKitContext(await requireRuntimeCwd());
				if (initialContext?.kind === "workspace") {
					const { runSuperprojectOverviewTui } = await import("../../workspaces/tui/superproject-overview-tui.ts");
					await runSuperprojectOverviewTui(initialContext.root);
					return;
				}
				if (!hasInteractiveTTY) {
					console.error(
						"Interactive overview requires a TTY. Use 'devkit statistics --plain' or 'devkit statistics --json' instead.",
					);
					process.exitCode = 1;
					return;
				}
				const cwd = await requireProjectRoot();
				const core = new Core(cwd);
				const config = await core.filesystem.loadConfig();

				if (!config) {
					console.error("No devkit project found. Initialize one first with: devkit init");
					process.exit(1);
				}

				const { runDevKitTuiShell } = await import("../../../app/tui/app-shell.ts");
				await runDevKitTuiShell({
					core,
					initialTab: "overview",
				});
			} catch (err) {
				reportCommandFailure("Failed to display project overview", err);
			}
		});
}
