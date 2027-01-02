import { Argument, type Command } from "commander";
import { onTerminationSignals, watchStarterExited } from "../../../app/cli/cli-parent.ts";
import { requireProjectOrSuperprojectRoot, requireProjectRoot } from "../../../app/cli/project.ts";
import { Core } from "../../../app/devkit.ts";
import { bindQuality, selectedQuality } from "../../planning/services/quality.ts";
import { type Capability, capabilities } from "../domain/provider.ts";
import {
	type Check,
	configuredProfiles,
	coverageStore,
	inspectQuality,
	inspectStored,
	inspectTool,
	planQuality,
	profileStatus,
	qualityPlan,
	runProfile,
	runQuality,
	saveNative,
	saveRollup,
} from "../services/application.ts";
import { qualityQuery } from "../services/dashboard.ts";
import { importCoverage } from "../services/import-coverage.ts";
import { coverageRollup } from "../services/rollup.ts";
import { saveTests } from "../services/test-store.ts";
import { history, historyKeys } from "./history.ts";
export function registerQualityCommand(program: Command) {
	program
		.command("quality")
		.description("inspect or run local quality checks and evaluate revision-scoped evidence")
		.addArgument(
			new Argument("<check>").choices([
				"query",
				"coverage",
				"biome",
				"types",
				"test",
				"inspect",
				"plan",
				"run",
				"profiles",
				"evaluate",
				"status",
				"evidence",
			]),
		)
		.addArgument(new Argument("[capabilities...]", "for plan/run").choices([...capabilities]))
		.option("--filters <json>", "read-only dashboard filters for query")
		.option("--provider <id>", "choose a built-in provider")
		.option("--package-root <path>", "select a source package inside this repository")
		.option("--allow-execution", "trust this checkout to execute local tools, scripts and tests")
		.option("--file <path>", "run Bun tests from one project file")
		.option("--profile <name>", "execute the project quality:plan:<name> Bun test profile")
		.option("--rollup", "read the same relative manifest in each authorized repository of this scope")
		.option("--manifest <file>", "validate and combine a coverage campaign")
		.option("--test-history", "use the test observation collection for history maintenance")
		.option("--persist", "save test observations or coverage history")
		.option(
			"--history <operation>",
			"analyze, compare, patch, trend, gaps, report, list, inspect, export, verify, rebuild, usage, pin, unpin or cleanup",
		)
		.option("--report-format <format>", "native coverage report: markdown, json, html or lcov")
		.option("--group-by <level>", "repository, package, module, directory or file")
		.option("--metric <dimension>", "lines, branches, functions or statements")
		.option("--path <prefix>", "filter analysis by repository path")
		.option("--merge-base", "use the unique common ancestor for patch or comparison")
		.option("--ownership", "include optional current Architecture context for findings")
		.option("--snapshot <id>", "select a coverage:v1 snapshot")
		.option("--campaign <id>", "filter history by campaign")
		.option("--repository <id>", "filter by repository identity")
		.option("--revision <sha>", "filter by source revision")
		.option("--scope <name>", "filter history or export this native report")
		.option("--limit <count>", "history page size (1-100)")
		.option("--offset <count>", "history page offset")
		.option("--max-count <count>", "retained snapshot count")
		.option("--max-days <days>", "maximum age of unprotected snapshots")
		.option("--max-bytes <bytes>", "retained coverage storage budget")
		.option("--apply", "execute coverage cleanup instead of previewing")
		.option("--base-revision <sha>", "evaluate changed executable lines")
		.option("--details", "include source measurements, gaps and excluded paths")
		.option("--lcov", "write validated aggregate to stdout")
		.option("--coverage", "include LCOV in the test result")
		.option("--timeout-ms <ms>", "total check deadline in milliseconds")
		.option("--max-output-bytes <bytes>", "combined capture limit for output and reports")
		.option("--quality-profile <name>", "select a configured multi-provider profile")
		.option("--task <id>", "use the Task quality-profile reference in this owner")
		.option("--reference <ref>", "inspect a stored quality:v1 reference")
		.option("--baseline <ref>", "compare coverage with a compatible reference")
		.option("--json", "print structured evidence with raw diagnostics")
		.action(
			async (
				command:
					| "query"
					| "coverage"
					| Check
					| "inspect"
					| "run"
					| "plan"
					| "profiles"
					| "status"
					| "evaluate"
					| "evidence",
				wanted: Capability[],
				options,
			) => {
				if (command === "query") {
					if (wanted.length || Object.keys(options).some((k) => !["filters", "json"].includes(k)))
						throw Error("Use quality query --filters <json>.");
					const core = new Core(await requireProjectRoot(), { enableWatchers: false });
					const result = await supervised((signal) => qualityQuery(core, JSON.parse(options.filters ?? "{}"), signal));
					console.log(JSON.stringify(result, null, options.json ? undefined : 2));
					return;
				}
				if (options.filters !== undefined) throw Error("Use quality query with filters.");
				if (historyKeys.some((k) => options[k] !== undefined)) {
					if (command !== "coverage" || wanted.length || !options.history)
						throw new Error("Use quality coverage --history <operation>.");
					return supervised((signal) => history(options, signal));
				}
				if (
					options.persist &&
					!(command === "coverage"
						? options.manifest
						: (command === "test" || command === "run") &&
							(command === "test" || wanted.includes("test") || options.coverage || wanted.includes("coverage")) &&
							!options.task &&
							!options.qualityProfile)
				)
					throw new Error("Persist a test execution or coverage manifest only.");
				if (options.rollup) {
					if (
						command !== "coverage" ||
						wanted.length ||
						!options.manifest ||
						Object.keys(options).some((k) => !["manifest", "rollup", "details", "json", "persist"].includes(k))
					)
						throw new Error("Use quality coverage --rollup --manifest <file> [--json] [--details].");
					const root = await requireProjectOrSuperprojectRoot();
					const { result, snapshot } = await supervised(async (signal) => {
						const store = options.persist ? await coverageStore(new Core(root), signal) : undefined;
						const result = await coverageRollup(root, options.manifest, options.details);
						return { result, snapshot: store ? await saveRollup(store, result) : undefined };
					});
					console.log(JSON.stringify({ ...result, snapshot }));
					if (result.status !== "complete") process.exitCode = 1;
					return;
				}
				const core = new Core(await requireProjectRoot());
				if (command === "coverage") {
					if (
						(options.lcov && (options.json || options.details)) ||
						wanted.length ||
						Object.keys(options).some(
							(k) => !["manifest", "baseRevision", "details", "lcov", "json", "persist"].includes(k),
						) ||
						(!options.manifest && (options.lcov || options.baseRevision || options.details))
					)
						throw new Error("Select a coverage manifest and reporting options only.");
					const result = await supervised((signal) =>
						importCoverage(core, options.manifest, options.baseRevision, options.persist ? signal : undefined),
					);
					if (!("status" in result)) return console.log(JSON.stringify(result));
					if (result.snapshot && !options.json) console.error(result.snapshot);
					const { lcov, units, sources, excluded, identity, rejected, ...summary } = result;
					if (options.lcov) {
						if (summary.lineExport === "incomplete")
							throw new Error("LCOV requires line identities for every measurement. Use --json --details.");
						if (!lcov || summary.status !== "complete" || options.json || options.details)
							throw new Error("LCOV requires a complete compatible campaign.");
						console.error("LCOV projects binary line hits only. Use --json --details for native counters.");
						process.stdout.write(lcov);
					} else if (options.json)
						console.log(
							JSON.stringify(
								options.details
									? { ...summary, units, sources, excluded, identity, rejected }
									: { ...summary, excluded: excluded.length },
							),
						);
					else {
						const t = summary.totals;
						console.log(summary.campaign.campaign, summary.status, summary.campaign.revision);
						console.log(summary.nativeFiles, "files with native measurements");
						console.log(
							t.covered + "/" + t.lines,
							"measured lines covered,",
							summary.measured + "/" + summary.eligible,
							"eligible files measured,",
							summary.zeroHit,
							"zero-hit,",
							t.unmeasured,
							"unmeasured,",
							t.unsupported,
							"unsupported,",
							excluded.length,
							"excluded,",
							summary.incompatible.length,
							"incompatible",
						);
						console.log(
							JSON.stringify({
								modules: summary.modules,
								missing: summary.missing,
								providers: summary.provenance.map((p) => [p.scope, p.provider, p.version, p.platform]),
								patch: summary.patch,
							}),
						);
						if (options.details)
							console.log(
								JSON.stringify({ sources, excluded, identity, rejected, incompatible: summary.incompatible }),
							);
					}
					if (summary.status !== "complete") process.exitCode = 1;
					return;
				}
				if (options.manifest || options.baseRevision || options.details || options.lcov)
					throw new Error("Use quality coverage for report options.");
				if (command !== "run" && command !== "plan" && wanted.length)
					throw new Error("Use quality plan or quality run to select capabilities.");
				if (
					options.qualityProfile !== undefined ||
					options.task !== undefined ||
					options.reference !== undefined ||
					options.baseline !== undefined ||
					command === "profiles" ||
					command === "status" ||
					command === "evaluate" ||
					command === "evidence"
				) {
					if (
						wanted.length ||
						["packageRoot", "provider", "file", "profile", "coverage"].some((key) => options[key] !== undefined)
					)
						throw new Error("Profile checks cannot be overridden.");
					if (options.task !== undefined && !options.task.trim()) throw new Error("Expected a Task ID.");
					return profiles(core, command, options);
				}
				const packageRoot = options.packageRoot;
				if (command === "inspect") {
					if (options.allowExecution) {
						const result = await supervised((signal) =>
							inspectTool(
								core,
								{
									allowExecution: options.allowExecution === true,
									provider: options.provider,
									packageRoot,
									file: options.file,
									coverage: options.coverage,
								},
								signal,
							),
						);
						if (options.json) console.log(JSON.stringify(result));
						else console.log(result.provider, result.version ?? "unknown", result.reason ?? "compatible");
						if (!result.compatible) process.exitCode = 1;
						return;
					}
					const info = await inspectQuality(core, packageRoot);
					if (!options.json)
						for (const p of info.catalog.filter((c) => !info.providers.some((v) => v.id === c.id)))
							console.log(p.id, "not detected", p.requirements);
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
							plan.native?.steps.map((s) => s.phase + " " + s.args.join(" ")) ?? plan.args,
							plan.discoveryPending ? "Profile resolved only at execution." : "",
							"Run with --allow-execution.",
						);
					return;
				}
				if (request.coverage && options.profile !== undefined && !options.json)
					throw new Error("Use --json for separate profile coverage reports.");
				const result = await supervised((signal) =>
					runQuality(
						core,
						{
							...request,
							timeoutMs: options.timeoutMs === undefined ? undefined : Number(options.timeoutMs),
							maxOutputBytes: options.maxOutputBytes === undefined ? undefined : Number(options.maxOutputBytes),
							allowExecution: options.allowExecution === true,
							persistCoverage: options.persist === true,
						},
						signal,
					),
				);
				const snapshot =
					options.persist && result.inventory?.campaign
						? await supervised((signal) => saveNative(core, result, signal))
						: undefined;
				const testRun = options.persist
					? await supervised((signal) => saveTests(core, result, signal, snapshot))
					: undefined;
				if (options.persist && request.coverage && !snapshot)
					console.error("No validated coverage observation to persist.");
				if (testRun && !options.json) console.error("Test run", testRun);
				if (snapshot && !options.json) console.error(snapshot);
				if (options.json) console.log(JSON.stringify({ ...result, snapshot, testRun }));
				else if (command === "run" && (!request.coverage || result.raw?.steps)) {
					console.log(
						result.provider ?? command,
						result.version ?? "",
						result.status,
						result.inventory?.campaign?.metrics.repository ?? "",
						result.summary,
						result.reason ?? "",
					);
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
				process.exitCode =
					result.status === "passed" && (!options.persist || snapshot || (!request.coverage && testRun))
						? 0
						: result.status === "cancelled"
							? 130
							: 1;
			},
		);
}

async function supervised<T>(run: (signal: AbortSignal) => Promise<T>) {
	const controller = new AbortController();
	const timer = setInterval(() => {
		if (watchStarterExited()) controller.abort();
	}, 500);
	timer.unref();
	const dispose = onTerminationSignals(() => controller.abort());
	try {
		return await run(controller.signal);
	} finally {
		clearInterval(timer);
		dispose();
	}
}

type ProfileOptions = {
	qualityProfile?: string;
	task?: string;
	reference?: string;
	baseline?: string;
	allowExecution?: boolean;
	timeoutMs?: string;
	maxOutputBytes?: string;
	json?: boolean;
};
async function profiles(core: Core, command: string, options: ProfileOptions) {
	const print = (value: unknown) => console.log(JSON.stringify(value, null, options.json ? undefined : 2));
	if (command === "profiles") {
		if (options.task || options.reference || options.qualityProfile || options.baseline)
			throw new Error("Use profiles without a selection.");
		return print(await configuredProfiles(core));
	}
	if (command === "evidence") {
		if (!options.reference || options.task || options.qualityProfile || options.baseline)
			throw new Error("Select one --reference for evidence inspection.");
		const result = await inspectStored(core, options.reference);
		print(result);
		if (!result.current) process.exitCode = 1;
		return;
	}
	if (options.reference || !["plan", "run", "evaluate", "status"].includes(command))
		throw new Error("Use plan, run, evaluate or status with --quality-profile or --task.");
	const task = options.task ? await core.fs.loadTask(options.task) : undefined;
	if (options.task && task?.id !== options.task) throw new Error("Task not found in the selected owner.");
	const name = task ? selectedQuality(task) : options.qualityProfile;
	if (!name || (options.qualityProfile && name !== options.qualityProfile))
		throw new Error("Select a matching --quality-profile or add a quality-profile:<name> Task reference.");
	const binding = task ? await bindQuality(core, task) : undefined;
	if (command === "plan") return print(await qualityPlan(core, name));
	const result = await supervised((signal) =>
		(command === "run" ? runProfile : profileStatus)(core, name, {
			signal,
			task: binding,
			baseline: options.baseline,
			allowExecution: options.allowExecution,
			timeoutMs: options.timeoutMs === undefined ? undefined : Number(options.timeoutMs),
			maxOutputBytes: options.maxOutputBytes === undefined ? undefined : Number(options.maxOutputBytes),
		}),
	);
	if (options.json) print(result);
	else {
		console.log(result.profile, result.verdict, result.executed, "executed", result.reused, "reused");
		for (const check of result.checks) {
			console.log(
				check.provider ?? "unavailable",
				check.status,
				check.reused ? "reused" : "",
				check.reason ?? "",
				check.reference ?? "",
				check.limitations?.join(", ") ?? "",
			);
			for (const gate of check.gates)
				for (const condition of gate.conditions)
					if (!condition.passed)
						console.log(
							gate.id,
							condition.blocking ? "blocking" : "info",
							condition.name,
							condition.observed,
							"expected",
							condition.required,
						);
		}
		console.log(result.next);
	}
	if (result.verdict !== "passed") process.exitCode = 1;
}
