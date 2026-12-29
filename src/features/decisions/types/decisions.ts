import type { RecordSource } from "../../../shared/types/index.ts";
import type { LinkedDecisionSummary, RecordBacklinks } from "../../records/types/records.ts";
export interface DecisionCreateInput {
	title: string;
	status?: string;
	context?: string;
	decision?: string;
	consequences?: string;
	alternatives?: string;
}

export interface DecisionUpdateInput {
	/** The revision the caller read. The update is refused when the file has another one by now. */
	expectedRevision?: string;
	title?: string;
	status?: string;
	/** Empty text clears the replacement link; omission preserves it. */
	supersededBy?: string;
	context?: string;
	decision?: string;
	consequences?: string;
	alternatives?: string;
}

export interface DecisionSourceQuestion {
	projectId?: string;
	taskId: string;
	index: number;
}

export interface PendingPromotion {
	sourceHash: string;
	sourceFile: string;
	/** Project-relative file names and their expected contents after rewriting links, for Git retries. */
	linkHashes?: Record<string, string>;
}

export interface Decision {
	/**
	 * The hash of the file that this decision was read from or saved to. A decision is always shown from one file, so
	 * this is also the revision that people and agents pass to an edit. A task needs two values, see `Task.fileRevision`.
	 */
	revision?: string;
	recordSource?: RecordSource;
	/** Shared with the answered question when its project decision is published. */
	promotionId?: string;
	/** The task answer that originated this decision, if it was promoted. */
	sourceQuestion?: DecisionSourceQuestion;
	/** Workspace key of the project this decision was moved from. Project-local references keep that scope. */
	sourceProject?: string;
	sourceDecisionId?: string;
	/** Source revision present on the destination between publishing a workspace move and consuming the project file. */
	pendingPromotion?: PendingPromotion;
	id: string;
	title: string;
	date: string;
	updatedDate?: string;
	supersededBy?: string;
	status: string;
	context: string;
	decision: string;
	consequences: string;
	alternatives?: string;
	readonly rawContent: string; // Raw markdown content without frontmatter
	/**
	 * The file name, set when listed from disk. Decisions are stored flat, so this is a file name
	 * directly inside the decisions folder, or inside the archive folder for decisions when
	 * `archived` is set.
	 */
	path?: string;
	/** True when the decision's file is in the archive folder for decisions. An archived decision is read-only. */
	archived?: boolean;
}

export interface DecisionCapabilities {
	canEdit: boolean;
	canAccept: boolean;
	canReject: boolean;
	canSupersede: boolean;
	canArchive: boolean;
	canRestore: boolean;
	canDelete: boolean;
	acceptedStatus?: string;
	rejectedStatus?: string;
	supersededStatus?: string;
}

export interface DecisionLineage {
	supersedes: LinkedDecisionSummary[];
	supersededBy?: LinkedDecisionSummary;
	activeSuccessor?: LinkedDecisionSummary;
}

export interface DecisionDetail {
	decision: Decision;
	capabilities: DecisionCapabilities;
	lineage: DecisionLineage;
	referencedBy: RecordBacklinks;
}

export type DecisionSupersedeTarget = { existingId: string } | DecisionCreateInput;

export interface DecisionSupersedeResult {
	superseded: Decision;
	successor: Decision;
	createdSuccessor: boolean;
}
