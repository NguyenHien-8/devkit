import { RecordRefusedError } from "../../../shared/entity-id.ts";
import { decisionNotFoundMessage } from "../../decisions/domain/decision-id.ts";
import { documentNotFoundMessage } from "../../documents/domain/document-id.ts";
import {
	formatDocumentationReferencesMessage,
	formatVacatedIdCleanupMessage,
	type VacatedIdCleanupReport,
} from "../../tasks/domain/task-links.ts";
import type { ContentRecord, ContentRecordKind } from "../types/records.ts";

export class DocumentNotFoundError extends Error {}

export class DecisionNotFoundError extends Error {}

/**
 * The words of each content record kind. Every message, commit subject and report of archive,
 * restore and delete is built from these, so documents and decisions say the same things in their
 * own nouns. A new kind is one more entry here.
 * - `singular`, `plural`, `sentenceStart`: the noun, as in "Archived document doc-1", "Archived
 *   documents are read-only" and "Document doc-1 was archived".
 * - `cliCommand`: the command group that changes the kind, named in the read-only message.
 * - `folderName`: the folder a record of the kind is in when it is not archived.
 * - `notFound`: the answer when no record of the kind claims an ID.
 */
export const CONTENT_RECORD_WORDS = {
	document: {
		singular: "document",
		plural: "documents",
		sentenceStart: "Document",
		cliCommand: "devkit doc",
		folderName: "docs folder",
		notFound: documentNotFoundMessage,
	},
	decision: {
		singular: "decision",
		plural: "decisions",
		sentenceStart: "Decision",
		cliCommand: "devkit decision",
		folderName: "decisions folder",
		notFound: decisionNotFoundMessage,
	},
} as const satisfies Record<ContentRecordKind, unknown>;

/** The words of each operation: the start of its commit subject, what was done, and how it is reported. */
const CONTENT_RECORD_OPERATION_WORDS = {
	archive: { commitVerb: "Archive", done: "archived", reported: "Archived" },
	restore: { commitVerb: "Restore", done: "restored", reported: "Restored" },
	delete: { commitVerb: "Delete", done: "deleted", reported: "Deleted" },
} as const;

export type ContentRecordOperation = keyof typeof CONTENT_RECORD_OPERATION_WORDS;

/**
 * A change targeted a document or decision that is in the archive, where it is read-only: an
 * update, or archiving it a second time. Restoring it is the way to change it, so the message names
 * the command.
 */
export class ContentRecordArchivedError extends RecordRefusedError {
	constructor(kind: ContentRecordKind, id: string) {
		const words = CONTENT_RECORD_WORDS[kind];
		super(
			`${words.sentenceStart} ${id} is archived. Archived ${words.plural} are read-only. Restore it first: ${words.cliCommand} restore ${id}`,
		);
		this.name = "ContentRecordArchivedError";
	}
}

/** Restore or delete targeted a document or decision that is not archived; both act on archived ones only. */
export class ContentRecordNotArchivedError extends RecordRefusedError {
	constructor(kind: ContentRecordKind, id: string, operation: "restore" | "delete") {
		const words = CONTENT_RECORD_WORDS[kind];
		super(
			operation === "delete"
				? `${words.sentenceStart} ${id} is not archived. A ${words.singular} must be archived before it can be deleted.`
				: `${words.sentenceStart} ${id} is not archived, so there is nothing to restore.`,
		);
		this.name = "ContentRecordNotArchivedError";
	}
}

/**
 * Archive or restore found a file already at the path the record's file would move to. Neither file
 * was moved or changed. `takenPath` is written from the project root.
 */
export class ContentRecordFileExistsError extends RecordRefusedError {
	constructor(kind: ContentRecordKind, id: string, operation: "archive" | "restore", takenPath: string) {
		const words = CONTENT_RECORD_WORDS[kind];
		super(
			operation === "archive"
				? `${words.sentenceStart} ${id} cannot be archived: the archive already has a file at ${takenPath}.`
				: `${words.sentenceStart} ${id} cannot be restored: the ${words.folderName} already has a file at ${takenPath}.`,
		);
		this.name = "ContentRecordFileExistsError";
	}
}

/** The line every view of an archived document shows above the document, on every interface. */
export const ARCHIVED_DOCUMENT_NOTICE = "This document is archived and read-only.";

/**
 * Outcome of archiving or restoring a document or decision. `listedAsDocumentationBy` holds the IDs
 * of the tasks and drafts whose `documentation` list names the path the file left. Core changes none
 * of them, because the record keeps its ID, so every interface reports them and a person can update
 * them.
 */
export interface ContentRecordChangeResult {
	id: string;
	listedAsDocumentationBy: string[];
}

/**
 * Outcome of deleting a document or decision. The cleanup report names the records, in this project
 * and in the other workspace projects, that lost their link to it and those that keep one.
 */
export interface ContentRecordDeletionResult extends VacatedIdCleanupReport {
	id: string;
}

/**
 * What every interface reports after archive or restore of a document or decision, one line each:
 * the confirmation, then the tasks and drafts that still name the path the file left, when there are
 * any.
 */
export function describeContentRecordChange(
	kind: ContentRecordKind,
	operation: "archive" | "restore",
	result: ContentRecordChangeResult,
): string[] {
	const confirmation = `${CONTENT_RECORD_OPERATION_WORDS[operation].reported} ${CONTENT_RECORD_WORDS[kind].singular} ${result.id}`;
	const references = formatDocumentationReferencesMessage(result.listedAsDocumentationBy);
	return references ? [confirmation, references] : [confirmation];
}

/**
 * What every interface reports after deleting a document or decision, one line each: the
 * confirmation, then the records that lost their link to it and those that keep one, when there are
 * any.
 */
export function describeContentRecordDeletion(kind: ContentRecordKind, result: ContentRecordDeletionResult): string[] {
	const confirmation = `${CONTENT_RECORD_OPERATION_WORDS.delete.reported} ${CONTENT_RECORD_WORDS[kind].singular} ${result.id}`;
	const cleanup = formatVacatedIdCleanupMessage(result.id, result);
	return cleanup ? [confirmation, ...cleanup.split("\n")] : [confirmation];
}

/**
 * What the shared archive, restore and delete need from one content record kind, besides its words
 * (`CONTENT_RECORD_WORDS`) and its storage (`FileSystem.contentRecordStorage`): how an ID is
 * resolved, and how a running server's lists and search follow a record that left or reached its
 * folder. `Core.contentRecords` builds one per kind.
 */
export interface ContentRecordOperations<R extends ContentRecord> {
	/** The record an ID names, in its folder or in the archive (`archived` set). Null when none claims it. */
	find(id: string): Promise<R | null>;
	/** The record's file left its folder for the archive. */
	leftFolder(record: R): void;
	/** The record's file reached its folder from the archive. */
	reachedFolder(record: R): void;
}

/** A copy of a record without the `archived` flag, as a record that is listed from its folder is. */
export function withoutArchivedFlag<R extends ContentRecord>(record: R): R {
	const copy = { ...record };
	delete copy.archived;
	return copy;
}

/**
 * A change is on disk and only its commit failed. The message says both, so nobody runs the change
 * again: "Task TASK-1 was archived, but committing the change failed: <reason>". The archive,
 * restore and delete operations of tasks, documents and decisions throw this one error for that
 * case, and every interface reports the message as it is.
 *
 * `change` is the part before the comma, for example `Task TASK-1 was archived`. Where the browser
 * calls the operation, core tags the error with `markRecordAlreadyMoved` as well, so that the page
 * refreshes instead of offering the change again.
 */
export class ChangeNotCommittedError extends Error {
	constructor(change: string, cause: unknown) {
		const reason = cause instanceof Error ? cause.message : String(cause);
		super(`${change}, but committing the change failed: ${reason}`);
		this.name = "ChangeNotCommittedError";
	}
}

/** The subject of the commit an operation makes, for example `devkit: Archive decision decision-2`. */
export function contentRecordCommitSubject(
	kind: ContentRecordKind,
	operation: ContentRecordOperation,
	id: string,
): string {
	return `devkit: ${CONTENT_RECORD_OPERATION_WORDS[operation].commitVerb} ${CONTENT_RECORD_WORDS[kind].singular} ${id}`;
}

/** The error for an operation whose change is on disk while its commit failed: "Decision decision-2 was archived, but ...". */
export function contentRecordNotCommittedError(
	kind: ContentRecordKind,
	operation: ContentRecordOperation,
	id: string,
	cause: unknown,
): ChangeNotCommittedError {
	const change = `${CONTENT_RECORD_WORDS[kind].sentenceStart} ${id} was ${CONTENT_RECORD_OPERATION_WORDS[operation].done}`;
	return new ChangeNotCommittedError(change, cause);
}
