import { createInterface } from "node:readline";
import { Command, Option } from "commander";
import { onTerminationSignals } from "../../../app/cli/cli-parent.ts";
import { requireProjectRoot } from "../../../app/cli/project.ts";
import { Core } from "../../../app/devkit.ts";
import { actions, continuity, type Options, openContinuitySession } from "../services/continuity.ts";
import { migrateCheckpoints } from "../services/migrate.ts";

export function registerContinuity(program: Command) {
	const group = program
		.command("continuity")
		.description("save and inspect private Task checkpoints without changing Git or Task records");
	group
		.command("migrate")
		.description("preview or import a verified external owner checkpoint directory")
		.requiredOption("--agent <family>")
		.option("--store <directory>")
		.option("--expected <digest>")
		.option("--apply")
		.option("--json")
		.action(async (o) => {
			const core = new Core(await requireProjectRoot(), { enableWatchers: false });
			console.log(JSON.stringify(await migrateCheckpoints(core, o.agent, o.store, o.apply, o.expected)));
		});
	group
		.command("session")
		.description("read one JSON argument array per line for this Task and emit one JSON result per action")
		.argument("<task>", "exact local Task ID")
		.requiredOption("--agent <family>", "agent family")
		.option("--store <directory>", "private absolute directory outside Git and project data")
		.option("--related <keys...>", "explicit read access to pinned external repository keys")
		.option("--allow-execution", "permit individually authorized run actions")
		.action(session);
	for (const action of actions) {
		const cmd = group
			.command(action)
			.description(
				{
					save: "checkpoint progress and reconcile reviewed drift",
					status: "inspect current Task and worktree",
					verify: "check integrity, changes and evidence",
					resume: "read compact recovery context",
					review: "record an explicit review of progress and evidence",
					close: "seal a completed Task checkpoint",
					run: "bracket a trusted verification with checkpoints",
					export: "print a reviewed handoff and digest",
					discover: "list checkpoints of this project",
					bootstrap: "resume the unique open or bound checkpoint",
					bind: "select an existing Task for a session",
					storage: "show the resolved private folder",
				}[action],
			)
			.requiredOption("--agent <family>", "agent family, shared across accounts of that family")
			.option("--store <directory>", "private absolute directory outside Git and project data")
			.option("--json", "compact JSON output");
		const needsTask = !["storage", "discover", "bootstrap"].includes(action);
		if (!["storage", "discover"].includes(action))
			cmd.option("--related <keys...>", "explicit read access to pinned external repository keys");
		if (needsTask) cmd.argument("<task>", "exact local Task ID");
		if (["bind", "discover", "bootstrap"].includes(action))
			cmd.option("--session <key>", "explicit local session label");
		actionOptions(cmd, action);
		async function invoke(options: Options & { json?: boolean }, task?: string) {
			const core = new Core(await requireProjectRoot(), { enableWatchers: false });
			const control = new AbortController();
			const dispose = action === "run" ? onTerminationSignals(() => control.abort()) : undefined;
			try {
				const result = await continuity(core, action, task, options, control.signal);
				console.log(JSON.stringify(result, null, options.json ? undefined : 2));
				if (
					(action === "verify" && "verified" in result && !result.verified) ||
					(action === "run" && (!("outcome" in result) || result.outcome !== "passed"))
				)
					process.exitCode = 1;
			} finally {
				dispose?.();
			}
		}
		if (needsTask) cmd.action((task, options) => invoke(options, task));
		else cmd.action((options) => invoke(options));
	}
}

function actionOptions(cmd: Command, action: (typeof actions)[number]) {
	if (["save", "bind", "review", "close", "run", "export"].includes(action))
		cmd.option("--expected <hash>", "required current snapshot ID for an existing checkpoint");
	if (action === "resume" || action === "verify")
		cmd.option("--handoff <sha256>", "compare a trusted export digest with the current local checkpoint");
	if (action === "save" || action === "resume")
		cmd.option("--recover-previous", "inspect the prior snapshot or recover a corrupt current snapshot");
	if (action === "save" || action === "run")
		cmd.option("--scope-change <reason>", "record authorized retirement or selection replacement");
	if (action === "review" || action === "close")
		cmd.option("--same-session", "use checks observed by this live session after reviewing their limitations");
	if (action === "save")
		cmd
			.option("--retire-input <paths...>", "remove obsolete pins with --scope-change")
			.option("--retire-check <names...>", "retire optional checks with --scope-change")
			.option("--objective <text>", "short objective")
			.option("--scope <text>", "authorized work only")
			.option("--next <text>", "next safe action")
			.option("--completed <text>", "completed work")
			.option("--pending <text>", "remaining work or none")
			.option("--decisions <text>", "decisions")
			.option("--blockers <text>", "blockers or none")
			.option("--input <paths...>", "project-relative pinned inputs")
			.option("--require <names...>", "additional required checks")
			.option("--accept-drift", "acknowledge inspected changes without restoring anything")
			.option("--confirm-stopped", "confirm interrupted process has stopped");
	if (action === "bind")
		cmd.option("--replace-binding <hash>", "replace only the binding returned by discover --session");
	if (action === "export") cmd.option("--confirm-export", "confirm summary and recipient");
	if (action === "review") cmd.requiredOption("--review <text>", "review conclusion and evidence basis");
	if (action === "close") cmd.option("--confirm-acceptance", "confirm Task acceptance");
	if (action === "run")
		cmd
			.addOption(new Option("--check <kind>").choices(["biome", "types", "test", "build"]).makeOptionMandatory())
			.option("--allow-execution", "trust the selected project check")
			.option("--timeout-ms <ms>", "execution deadline", Number)
			.option("--name <key>", "stable check label")
			.option("--file <path>", "test one file")
			.option("--profile <name>", "project test profile");
}

// A session has one trusted project, Task and store. Only action options can come from stdin.
async function session(task: string, scope: Options) {
	const core = new Core(await requireProjectRoot(), { enableWatchers: false });
	const control = new AbortController();
	const perform = await openContinuitySession(core, task, scope);
	const lines = createInterface({ input: process.stdin, crlfDelay: Number.POSITIVE_INFINITY, terminal: false });
	const dispose = onTerminationSignals(() => {
		control.abort();
		lines.close();
	});
	try {
		for await (const line of lines) {
			control.signal.throwIfAborted();
			let args: unknown;
			try {
				args = JSON.parse(line);
			} catch {
				throw new Error("Invalid continuity session JSON.");
			}
			if (!Array.isArray(args) || !args.every((arg) => typeof arg === "string"))
				throw new Error("Expected a JSON array of continuity arguments.");
			const [action, ...argv] = args;
			if (
				action !== "run" &&
				action !== "status" &&
				action !== "resume" &&
				action !== "save" &&
				action !== "review" &&
				action !== "close"
			)
				throw new Error("Invalid continuity session action.");
			const cmd = new Command(action).exitOverride().helpOption(false).allowExcessArguments(false);
			actionOptions(cmd, action);
			cmd.parse(argv, { from: "user" });
			const result = await perform(action, cmd.opts(), control.signal);
			console.log(JSON.stringify(result));
			if (action === "close") return;
			if ("outcome" in result && result.outcome !== "passed") {
				process.exitCode = 1;
				break;
			}
		}
		control.signal.throwIfAborted();
	} finally {
		lines.close();
		dispose();
	}
}
