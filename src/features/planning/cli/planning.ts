import type { Command } from "commander";
import { addHelpSchema } from "../../../app/cli/help-schema.ts";
import { JSON_SCHEMA_VERSION, printJson } from "../../../app/cli/json-output.ts";
import { createMultiValueAccumulator } from "../../../app/cli/options.ts";
import { openSelectedRecords } from "../../../app/cli/project.ts";
import { fields, type PlanKind, type PlanRecord } from "../domain/records.ts";
import {
	inspectPlan,
	listPlans,
	milestonePlan,
	mutatePlan,
	type PlanAction,
	type PlanChange,
} from "../services/planning.ts";

function output(cmd: Command) {
	return cmd
		.option("--plain", "print plain text (default)")
		.option("--json", "print versioned JSON")
		.hook("preAction", () => {
			if (cmd.opts().plain && cmd.opts().json) throw new Error("Choose --json or --plain.");
		});
}
function show(kind: string, data: object, json?: boolean) {
	if (json) {
		printJson({ schemaVersion: JSON_SCHEMA_VERSION, kind, ...data });
		return;
	}
	if ("records" in data && Array.isArray(data.records)) {
		for (const row of data.records as PlanRecord[])
			console.log(`${row.id} - ${row.title} (${row.revision})${row.parent ? ` ${row.parent}` : ""}`);
		if (!data.records.length) console.log("No matching records.");
		return;
	}
	function lines(obj: object, indent = "") {
		for (const [key, value] of Object.entries(obj)) {
			if (value === undefined || value === "" || key === "rawContent" || (Array.isArray(value) && !value.length))
				continue;
			if (typeof value === "object" && value !== null) {
				console.log(indent + key);
				lines(value, `${indent}  `);
			} else console.log(`${indent + key}: ${String(value)}`);
		}
	}
	lines(data);
}

function changes(cmd: Command, kind: PlanKind, edit: boolean) {
	if (edit) cmd.option("--title <text>", "rename without changing identity");
	cmd.option("-d, --description <text>", "strategic direction or specification purpose and expected outcomes");
	for (const key of fields[kind])
		cmd.option(`--${key} <text>`, `set ${key}${key === "acceptance" ? " (one observable criterion per line)" : ""}`);
	if (kind === "specification") {
		cmd
			.option("--milestone <id>", "assign to an active milestone")
			.option("--ref <id>", "link managed document or decision (repeat to set all)", createMultiValueAccumulator());
		if (edit)
			cmd
				.option("--clear-milestone", "detach from milestone")
				.option("--add-ref <id>", "add one reference", createMultiValueAccumulator())
				.option("--remove-ref <id>", "remove one reference", createMultiValueAccumulator())
				.option("--clear-refs", "remove all references");
	}
	return cmd;
}

export function registerPlanning(program: Command) {
	for (const kind of ["roadmap", "specification"] as const) {
		const group = program
			.command(kind)
			.description(
				kind === "roadmap"
					? "manage owner-local product goals and outcomes"
					: "manage requirements, task traceability and evidence",
			);
		const list = output(
			group
				.command("list")
				.description("list active records in this owner")
				.option("--archived", "list archived records")
				.option("--search <query>", "match ID, title or content"),
		);
		if (kind === "specification") list.option("--milestone <id>", "filter by parent milestone");
		list.action(async (options) =>
			show(
				`${kind}-list`,
				{
					records: await listPlans(await openSelectedRecords(), kind, {
						...options,
						query: options.search,
						parent: options.milestone,
					}),
				},
				options.json,
			),
		);
		output(
			addHelpSchema(group.command("view <id>"), {
				arguments: [{ name: "id", description: "exact ID or pinned reference" }],
			}).description("inspect hierarchy, progress and verification impact"),
		).action(async (id, options) => show(kind, await inspectPlan(await openSelectedRecords(), kind, id), options.json));
		const actions: PlanAction[] = ["create", "edit", "archive", "restore"];
		if (kind === "specification") actions.push("verify");
		for (const action of actions) {
			const create = action === "create";
			const cmd = output(group.command(action + (create ? " <title>" : " <id>")).description(`${action} one ${kind}`));
			if (!create) cmd.requiredOption("--revision <revision>", "revision from view");
			if (action === "verify")
				cmd
					.requiredOption("--basis <hash>", "reviewed specification and work fingerprint")
					.requiredOption("--evidence <text>", "verification performed, result and limitations");
			if (create || action === "edit") changes(cmd, kind, !create);
			cmd.action(async (arg, options) => {
				if (options.clearMilestone && options.milestone !== undefined)
					throw new Error("Choose a milestone or clear it.");
				if (options.clearRefs && options.ref) throw new Error("Choose --ref or --clear-refs.");
				const change: PlanChange = {
					...options,
					title: create ? arg : options.title,
					parent: options.clearMilestone ? null : options.milestone,
					references: options.clearRefs ? [] : options.ref,
					addReferences: options.addRef,
					removeReferences: options.removeRef,
				};
				const record = await mutatePlan(await openSelectedRecords(), kind, action, create ? undefined : arg, change);
				show(`${kind}-${action}`, { record }, options.json);
			});
		}
	}
}

export function registerMilestonePlan(group: Command) {
	output(
		group
			.command("plan <id>")
			.description("inspect progress or update the milestone outcome and roadmap")
			.option("--revision <revision>", "required for changes")
			.option("--roadmap <id>", "associate roadmap")
			.option("--clear-roadmap", "detach from roadmap")
			.option("--outcome <text>", "measurable outcome")
			.option("--release-goal <text>", "optional release goal"),
	).action(async (id, options) => {
		if (options.clearRoadmap && options.roadmap !== undefined) throw new Error("Choose a roadmap or clear it.");
		const edit =
			options.clearRoadmap ||
			options.roadmap !== undefined ||
			options.outcome !== undefined ||
			options.releaseGoal !== undefined;
		show(
			"milestone-plan",
			await milestonePlan(
				await openSelectedRecords(),
				id,
				edit ? { ...options, roadmap: options.clearRoadmap ? null : options.roadmap } : undefined,
			),
			options.json,
		);
	});
}
