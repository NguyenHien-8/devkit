import type { Command } from "commander";
import { requireRuntimeCwd } from "../../../app/cli/project.ts";
import { Core } from "../../../app/index.ts";
export function registerArchitectureCommands(program: Command, version: string) {
	program
		.command("architecture [args...]")
		.description("manage the built-in OKF architecture map and scanners")
		.allowUnknownOption()
		.helpOption(false)
		.action(async (args: string[]) => {
			const { runArchitecture } = await import("@devkit/architecture");
			const previous = process.cwd();
			try {
				process.chdir(await requireRuntimeCwd());
				const { architectureWorkSource, architectureRegistry } = await import("../services/architecture-work.ts");
				await runArchitecture(
					args,
					version,
					async (root) => architectureWorkSource(new Core(root, { enableWatchers: false })),
					await architectureRegistry(process.cwd()),
				);
			} finally {
				process.chdir(previous);
			}
		});
}
