import {
	assertSectionInputHasNoMarkerLines,
	DECISION_SECTION_KEYS,
} from "../../../infrastructure/markdown/structured-sections.ts";
import { RecordRefusedError } from "../../../shared/entity-id.ts";
import type { DecisionCreateInput, DecisionUpdateInput } from "../types/decisions.ts";

/** Shared field and marker validation for decision creation and partial updates. */
export function assertDecisionInput(
	input: DecisionCreateInput | DecisionUpdateInput,
	operation: "create" | "update",
): void {
	if (!input || typeof input !== "object" || Array.isArray(input)) {
		throw new RecordRefusedError(`Decision ${operation} must be a JSON object.`);
	}
	const allowed = new Set<string>([
		"title",
		"status",
		...DECISION_SECTION_KEYS,
		...(operation === "update" ? ["supersededBy", "expectedRevision"] : []),
	]);
	for (const [key, value] of Object.entries(input)) {
		if (!allowed.has(key) || (value !== undefined && typeof value !== "string")) {
			throw new RecordRefusedError(`Invalid decision field: ${key}. Expected text for ${[...allowed].join(", ")}.`);
		}
	}
	if ((operation === "create" && input.title === undefined) || (input.title !== undefined && !input.title.trim()))
		throw new RecordRefusedError("Decision title cannot be empty.");
	for (const key of DECISION_SECTION_KEYS) {
		try {
			assertSectionInputHasNoMarkerLines(input[key], key);
		} catch (error) {
			throw new RecordRefusedError((error as Error).message);
		}
	}
}
