import { RecordRefusedError } from "../../../shared/entity-id.ts";
import type { LinkedDecisionSummary } from "../../records/types/records.ts";
import type { Decision, DecisionCapabilities, DecisionLineage } from "../types/decisions.ts";
import { decisionIdKey, decisionIdsEqual } from "./decision-id.ts";

function findConfiguredStatus(statuses: readonly string[], targetLower: string): string | undefined {
	return statuses.find((item) => item.trim().toLowerCase() === targetLower);
}

export function resolveDecisionCapabilities(
	decision: Decision,
	statuses: readonly string[],
	readOnly = false,
): DecisionCapabilities {
	const acceptedStatus = findConfiguredStatus(statuses, "accepted");
	const rejectedStatus = findConfiguredStatus(statuses, "rejected");
	const supersededStatus = findConfiguredStatus(statuses, "superseded");

	if (readOnly || decision.recordSource) {
		return {
			canEdit: false,
			canAccept: false,
			canReject: false,
			canSupersede: false,
			canArchive: false,
			canRestore: false,
			canDelete: false,
			acceptedStatus,
			rejectedStatus,
			supersededStatus,
		};
	}

	if (decision.archived) {
		return {
			canEdit: false,
			canAccept: false,
			canReject: false,
			canSupersede: false,
			canArchive: false,
			canRestore: true,
			canDelete: true,
			acceptedStatus,
			rejectedStatus,
			supersededStatus,
		};
	}

	const currentLower = decision.status.trim().toLowerCase();
	const isSuperseded = currentLower === "superseded" || Boolean(decision.supersededBy);

	return {
		canEdit: true,
		canAccept: Boolean(acceptedStatus && currentLower !== "accepted" && !isSuperseded),
		canReject: Boolean(rejectedStatus && currentLower !== "rejected" && !isSuperseded),
		canSupersede: Boolean(supersededStatus && currentLower !== "rejected" && !isSuperseded),
		canArchive: true,
		canRestore: false,
		canDelete: false,
		acceptedStatus,
		rejectedStatus,
		supersededStatus,
	};
}

export function assertNoDecisionSupersessionCycle(
	sourceId: string,
	replacementId: string,
	allDecisions: readonly Decision[],
): void {
	const sourceKey = decisionIdKey(sourceId);
	const replacementKey = decisionIdKey(replacementId);
	if (!sourceKey || !replacementKey) return;
	if (sourceKey === replacementKey) {
		throw new RecordRefusedError("A decision cannot supersede itself.");
	}

	const byKey = new Map<string, Decision | null>();
	for (const item of allDecisions) {
		const key = decisionIdKey(item.id);
		if (key) byKey.set(key, byKey.has(key) ? null : item);
	}
	const successor = (key: string) => {
		const decision = byKey.get(key);
		if (decision === null) throw new RecordRefusedError(`Cannot verify replacement links because ${key} is ambiguous.`);
		return decision?.supersededBy;
	};

	const chain = [sourceKey, replacementKey];
	const visited = new Set<string>([sourceKey, replacementKey]);
	let cursor = successor(replacementKey);

	while (cursor) {
		const nextKey = decisionIdKey(cursor);
		if (!nextKey) break;
		chain.push(nextKey);
		if (nextKey === sourceKey) {
			throw new RecordRefusedError(`Decision supersession cycle detected: ${chain.join(" -> ")}.`);
		}
		if (visited.has(nextKey)) break;
		visited.add(nextKey);
		cursor = successor(nextKey);
	}
}

export function buildDecisionLineage(decision: Decision, allDecisions: readonly Decision[]): DecisionLineage {
	const byKey = new Map<string, Decision>();
	for (const item of allDecisions) {
		const key = decisionIdKey(item.id);
		if (key && !byKey.has(key)) byKey.set(key, item);
	}

	const targetKey = decisionIdKey(decision.id);
	const supersedes = allDecisions
		.filter((item) => item.supersededBy && targetKey && decisionIdsEqual(item.supersededBy, targetKey))
		.map(toLinkedDecisionSummary);

	const directKey = decision.supersededBy ? decisionIdKey(decision.supersededBy) : null;
	const direct = directKey ? byKey.get(directKey) : undefined;
	const supersededBy = direct
		? toLinkedDecisionSummary(direct)
		: decision.supersededBy
			? { id: decision.supersededBy, title: decision.supersededBy, status: "unknown" }
			: undefined;

	let activeCandidate = direct;
	const seen = new Set<string>(targetKey ? [targetKey] : []);
	while (activeCandidate?.supersededBy) {
		const currentKey = decisionIdKey(activeCandidate.id);
		if (currentKey) {
			if (seen.has(currentKey)) break;
			seen.add(currentKey);
		}
		const nextKey = decisionIdKey(activeCandidate.supersededBy);
		const next = nextKey ? byKey.get(nextKey) : undefined;
		if (!next) break;
		activeCandidate = next;
	}

	return {
		supersedes,
		...(supersededBy && { supersededBy }),
		...(activeCandidate && { activeSuccessor: toLinkedDecisionSummary(activeCandidate) }),
	};
}

export function toLinkedDecisionSummary(decision: Decision): LinkedDecisionSummary {
	return {
		id: decision.id,
		title: decision.title,
		status: decision.status,
		...(decision.archived && { archived: true }),
	};
}
