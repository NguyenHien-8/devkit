import { Argument, type Command } from "commander";
import { onTerminationSignals, watchStarterExited } from "../../../app/cli/cli-parent.ts";
import { requireProjectRoot } from "../../../app/cli/project.ts";
import { Core } from "../../../app/devkit.ts";
import { type Capability, capabilities } from "../domain/provider.ts";
import { type Check, inspectQuality, planQuality, runQuality } from "../services/application.ts";

export function registerQualityCommand(program: Command) {
	program
		.command("quality")
		.description("run one local project check and report revision-scoped evidence")
		.addArgument(new Argument("<check>").choices(["biome", "types", "test", "inspect", "plan", "run"]))
		.addArgument(new Argument("[capabilities...]", "for plan/run").choices([...capabilities]))
		.option("--provider <id>", "choose a built-in provider")
		.option("--package-root <path>", "select a source package inside this repository")
		.option("--allow-execution", "trust this checkout to execute local tools, scripts and tests")
		.option("--file <path>", "run Bun tests from one project file")
		.option("--profile <name>", "execute the project quality:plan:<name> Bun test profile")
		.option("--coverage", "include LCOV in the test result")
		.option("--timeout-ms <ms>", "total check deadline in milliseconds")
		.option("--max-output-bytes <bytes>", "combined capture limit for output and reports")
		.option("--json", "print structured evidence with raw diagnostics")
		.action(async (command: Check | "inspect" | "run" | "plan", wanted: Capability[], options) => {
			const core = new Core(await requireProjectRoot());
			if (command !== "run" && command !== "plan" && wanted.length)
				throw new Error("Use quality plan or quality run to select capabilities.");
			const packageRoot = options.packageRoot;
			if (command === "inspect") {
				const info = await inspectQuality(core, packageRoot);
				if (options.json) console.log(JSON.stringify(info));
				else
					for (const p of info.providers)
						console.log(
							p.id,
							p.available ? "detected" : "unavailable",
							p.capabilities.join(", "),
							p.error ?? p.requirements,
						);
				return;
			}
			const request = {
				check: command === "plan" || command === "run" ? undefined : command,
				capabilities: wanted,
				provider: options.provider,
				packageRoot,
				profile: options.profile,
				file: options.file,
				coverage: options.coverage || wanted.includes("coverage"),
			};
			if (command === "plan") {
				const plan = await planQuality(core, request);
				if (options.json) console.log(JSON.stringify(plan));
				else
					console.log(
						plan.provider,
						plan.capabilities.join(", "),
						plan.packageRoot,
						plan.args,
						plan.discoveryPending ? "Profile resolved only at execution." : "",
						"Run with --allow-execution.",
					);
				return;
			}
			if (request.coverage && options.profile !== undefined && !options.json)
				throw new Error("Use --json for separate profile coverage reports.");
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
						...request,
						timeoutMs: options.timeoutMs === undefined ? undefined : Number(options.timeoutMs),
						maxOutputBytes: options.maxOutputBytes === undefined ? undefined : Number(options.maxOutputBytes),
						allowExecution: options.allowExecution === true,
					},
					controller.signal,
				);
				if (options.json) console.log(JSON.stringify(result));
				else if (command === "run" && !request.coverage) {
					console.log(result.provider ?? command, result.status, result.summary, result.reason ?? "");
					for (const issue of result.findings
						.filter((f) => f.severity === "error" || f.severity === "fatal")
						.slice(0, 10))
						console.error(issue.path ?? "", issue.message);
				} else {
					console.error(result.check, result.status, result.reason ?? "");
					for (const pass of result.invocations ?? []) {
						console.error(pass.name);
						process.stdout.write(pass.raw.stdout);
						process.stderr.write(pass.raw.stderr);
					}
					if (result.raw?.stderr) process.stderr.write(result.raw.stderr);
					if (request.coverage) {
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
