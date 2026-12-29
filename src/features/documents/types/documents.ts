import type { RecordSource } from "../../../shared/types/index.ts";
import type { PendingPromotion } from "../../decisions/types/decisions.ts";
import type { RecordBacklinks } from "../../records/types/records.ts";
export type ManagedDocument = DocumentFields & {
	kind?: "managed";
	id: string;
	path?: string;
	sourceProject?: string;
	sourceDocumentId?: string;
	pendingPromotion?: PendingPromotion;
};
export type MarkdownDocumentFile = DocumentFields & { kind: "file"; id: ""; path: string };
export type Document = ManagedDocument | MarkdownDocumentFile;

interface DocumentFields {
	/**
	 * The hash of the file that this document was read from or saved to. A document is always shown from one file, so
	 * this is also the revision that people and agents pass to an edit. A task needs two values, see `Task.fileRevision`.
	 */
	revision?: string;
	recordSource?: RecordSource;
	/** Excluded files still own their IDs on disk. */
	excludedFromDevKit?: boolean;
	title: string;
	createdDate: string;
	updatedDate?: string;
	rawContent: string; // Raw markdown content without frontmatter
	labels?: string[];
	// Web UI specific fields
	name?: string;
	lastModified?: string;
	/**
	 * True when the document's file is in the archive folder for documents. `path` is then relative
	 * to that folder instead of the docs folder. An archived document can be viewed but not changed.
	 */
	archived?: boolean;
}

export interface DocumentCreateInput {
	title: string;
	content?: string;
	path?: string;
	labels?: string[];
}

export type DocumentSelectorKind = "managed" | "file";

export interface DocumentUpdateInput {
	id: string;
	selectorKind?: DocumentSelectorKind;
	/** The revision the caller read. The update is refused when the file has another one by now. */
	expectedRevision?: string;
	content?: string;
	clearContent?: boolean;
	title?: string;
	path?: string | null;
	labels?: string[];
	addLabels?: string[];
	removeLabels?: string[];
}

export interface DocumentCapabilities {
	canEdit: boolean;
	canEditMetadata: boolean;
	canAdopt: boolean;
	canArchive: boolean;
	canRestore: boolean;
	canDelete: boolean;
}

export interface DocumentDetail {
	document: Document;
	capabilities: DocumentCapabilities;
	referencedBy: RecordBacklinks;
}

export interface DocumentAdoptInput {
	title?: string;
	labels?: string[];
}
