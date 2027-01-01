import { formatMilestoneLink } from "../../milestones/domain/milestone-reference.ts";
import type { Milestone } from "../../milestones/types/milestones.ts";

export type PlanKind = "roadmap" | "specification";
export const prefixes = { roadmap: "r", specification: "spec" } as const;
export const fields = {
	roadmap: ["goal", "scope", "priorities", "outcomes"],
	specification: [
		"requirements",
		"nonfunctional",
		"scope",
		"exclusions",
		"constraints",
		"behavior",
		"failures",
		"acceptance",
		"guidance",
	],
} as const;
export type PlanText = Partial<Record<(typeof fields)[PlanKind][number], string>>;
export interface Claim {
	basis: string;
	evidence: string;
	at: string;
}
export interface PlanRecord extends PlanText {
	kind: PlanKind;
	id: string;
	creationKey: string;
	revision: string;
	title: string;
	description: string;
	parent?: string;
	archived: boolean;
	references: string[];
	claims: Claim[];
}
export type Parent = Pick<Milestone, "id" | "creationKey">;

// Relative to the owner that stored the relationship, even after a workspace move.
export function pin(row: Parent) {
	if (!row.creationKey) throw new Error(`Set planning metadata on ${row.id} to allocate a creation key first.`);
	return formatMilestoneLink(".", row);
}

export function select<T extends Parent>(rows: T[], selector: string, kind: string): T {
	const key = selector.trim().toLowerCase();
	const matches = rows.filter((r) => r.id.toLowerCase() === key || (r.creationKey && pin(r).toLowerCase() === key));
	const row = matches[0];
	if (!row || matches.length !== 1 || rows.some((r) => r !== row && r.id.toLowerCase() === row.id.toLowerCase()))
		throw new Error(
			`Missing, stale or ambiguous ${kind}. Read this owner's list and use an exact ID or pinned reference.`,
		);
	return row;
}

export function textField(input: unknown, field: string): string {
	if (typeof input !== "string" || !input.trim() || input.includes("\0"))
		throw new Error(`Expected nonempty text for ${field}.`);
	return input.trim();
}

export function optionalText(input: unknown, field: string) {
	return input === undefined ? undefined : textField(input, field);
}

export function planningId(reference: string) {
	return reference.match(/^\.::([^#]+)#/)?.[1] ?? reference;
}

export function validPin(value: unknown, kind: "roadmap" | "specification" | "milestone"): string | undefined {
	if (value === undefined) return;
	const prefix = kind === "milestone" ? "m" : prefixes[kind];
	if (typeof value !== "string" || !value.startsWith(`.::${prefix}-`) || !/^\.::[a-z]+-\d+#[\w-]+$/.test(value))
		throw new Error(`Invalid owner-relative ${kind} reference.`);
	return value;
}

export function planMetadata(row: Pick<Milestone, "roadmap" | "outcome" | "releaseGoal">) {
	return { devkit_roadmap: row.roadmap, devkit_outcome: row.outcome, devkit_release_goal: row.releaseGoal };
}
