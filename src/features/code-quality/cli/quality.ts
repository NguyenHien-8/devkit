import { Argument, type Command } from "commander";
import { onTerminationSignals, watchStarterExited } from "../../../app/cli/cli-parent.ts";
import { requireProjectRoot } from "../../../app/cli/project.ts";
import { Core } from "../../../app/devkit.ts";
import type { Check } from "../domain/reports.ts";
import { runQuality } from "../services/run.ts";

export function registerQualityCommand(program: Command) {
	program
		.command("quality")
		.description("run one local project check and report revision-scoped evidence")
		.addArgument(new Argument("<check>").choices(["biome", "types", "test"]))
		.option("--allow-execution", "trust this checkout to execute local tools, scripts and tests")
		.option("--file <path>", "run Bun tests from one project file")
		.option("--profile <name>", "execute the project quality:plan:<name> Bun test profile")
		.option("--coverage", "include LCOV in the test result")
		.option("--timeout-ms <ms>", "total check deadline in milliseconds")
		.option("--max-output-bytes <bytes>", "combined capture limit for output and reports")
		.option("--json", "print structured evidence with raw diagnostics")
		.action(async (check: Check, options) => {
			if (options.coverage && options.profile !== undefined && !options.json)
				throw new Error("Use --json for separate profile coverage reports.");
			const core = new Core(await requireProjectRoot());
			const controller = new AbortController();
			const timer = setInterval(() => {
				if (watchStarterExited()) controller.abort();
			}, 500);
			timer.unref();
			const dispose = onTerminationSignals(() => controller.abort());
			try {
				const result = await runQuality(
					core,
					{
						check,
						timeoutMs: options.timeoutMs === undefined ? undefined : Number(options.timeoutMs),
						maxOutputBytes: options.maxOutputBytes === undefined ? undefined : Number(options.maxOutputBytes),
						allowExecution: options.allowExecution === true,
						profile: options.profile,
						file: options.file,
						coverage: options.coverage,
					},
					controller.signal,
				);
				if (options.json) console.log(JSON.stringify(result));
				else {
					console.error(check, result.status, result.reason ?? "");
					for (const pass of result.invocations ?? []) {
						console.error(pass.name);
						process.stdout.write(pass.raw.stdout);
						process.stderr.write(pass.raw.stderr);
					}
					if (result.raw?.stderr) process.stderr.write(result.raw.stderr);
					if (options.coverage) {
						if (result.status === "passed" && result.coverage) process.stdout.write(result.coverage.lcov);
						else if (result.raw?.stdout) process.stderr.write(result.raw.stdout);
					} else if (result.raw?.stdout) process.stdout.write(result.raw.stdout);
				}
				process.exitCode = result.status === "passed" ? 0 : result.status === "cancelled" ? 130 : 1;
			} finally {
				clearInterval(timer);
				dispose();
			}
		});
}
