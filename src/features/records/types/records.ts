/**
 * The record kinds that are files of their own folder, with an archive folder beside it: documents
 * and decisions. Archive, restore and delete are written once for them, keyed by this kind; tasks
 * and drafts have their own operations. A new kind needs an entry in `CONTENT_RECORD_WORDS` and a
 * case in `Core.contentRecords` in src/app/devkit.ts and in
 * `FileSystem.contentRecordStorage`.
 */
export type ContentRecordKind = "document" | "decision";

/** The fields of a document or a decision that its archive, restore and delete read. */
export interface ContentRecord {
	id: string;
	/** Where the file is under its folder: a relative path for a document, a file name for a decision. */
	path?: string;
	/** True when the file is in the archive folder of its kind. */
	archived?: boolean;
}

export interface LinkedTaskSummary {
	id: string;
	title: string;
	status: string;
	relation: "explicit" | "origin" | "mention";
}

export interface LinkedDocumentSummary {
	id: string;
	selector: string;
	title: string;
	path?: string;
	archived?: boolean;
}

export interface LinkedDecisionSummary {
	id: string;
	title: string;
	status: string;
	archived?: boolean;
}

export interface RecordBacklinks {
	tasks: LinkedTaskSummary[];
	documents: LinkedDocumentSummary[];
	decisions: LinkedDecisionSummary[];
}

export interface AssetSaveInput {
	filename: string;
	bytes: Uint8Array;
	mimeType?: string;
}

export interface SavedAsset {
	filename: string;
	relativePath: string;
	absolutePath: string;
	mimeType: string;
	size: number;
	markdown: string;
	deduplicated: boolean;
}
