import { readFile } from "node:fs/promises";
import { basename, relative, sep } from "node:path";
import { markdownHeader } from "../../../infrastructure/markdown/document-file.ts";
import { parseMarkdown } from "../../../infrastructure/markdown/parser.ts";
import {
	planUnmarkedTaskSectionRepair,
	type UnmarkedSectionFinding,
} from "../../../infrastructure/markdown/structured-sections.ts";
import type { FileSystem } from "../../../infrastructure/storage/operations.ts";
import { decodeUtf8 } from "../../../infrastructure/storage/utf8.ts";
import { extractDraftIdFromFilename } from "../domain/task-path.ts";

export interface UnmarkedSectionFileReport {
	kind: "task" | "draft";
	id: string;
	path: string;
	projectPath: string;
	findings: UnmarkedSectionFinding[];
	before: string;
	after?: string;
}

export interface UnmarkedSectionRepairPlan {
	files: UnmarkedSectionFileReport[];
	repairableFiles: UnmarkedSectionFileReport[];
	blockedFiles: UnmarkedSectionFileReport[];
}

export interface UnmarkedSectionRepairResult {
	repairedFiles: UnmarkedSectionFileReport[];
}

function projectRelativePath(rootDir: string, path: string): string {
	return relative(rootDir, path).split(sep).join("/");
}

export async function previewUnmarkedTaskSectionRepair(fs: FileSystem): Promise<UnmarkedSectionRepairPlan> {
	const files: UnmarkedSectionFileReport[] = [];
	const candidates = (await fs.taskFilesForRecordMove({ skipUnreadableDirectories: true })).sort((left, right) =>
		left.path.localeCompare(right.path),
	);

	for (const candidate of candidates) {
		const bytes = await readFile(candidate.path).catch(() => null);
		if (!bytes) continue;
		let before: string;
		try {
			before = decodeUtf8(bytes);
		} catch {
			throw new Error(`Invalid UTF-8 in ${candidate.path}. Restore the original encoding before repairing sections.`);
		}
		const header = markdownHeader(before);
		if (!header) continue;
		let id: string;
		try {
			const { frontmatter } = parseMarkdown(header);
			id = String(frontmatter.id ?? "");
		} catch {
			continue;
		}
		if (!id) continue;
		const body = before.slice(header.length);
		const plan = planUnmarkedTaskSectionRepair(body);
		if (plan.findings.length === 0) continue;
		files.push({
			kind: candidate.draft ? "draft" : "task",
			id,
			path: candidate.path,
			projectPath: projectRelativePath(fs.rootDir, candidate.path),
			findings: plan.findings.map((finding) => ({ ...finding, line: finding.line + header.split("\n").length - 1 })),
			before,
			...(plan.rewrittenBody !== undefined && { after: header + plan.rewrittenBody }),
		});
	}

	return {
		files,
		repairableFiles: files.filter((file) => file.after !== undefined),
		blockedFiles: files.filter((file) => file.findings.some((finding) => !finding.repairable)),
	};
}

/**
 * Applies previously previewed marker repairs under each record's lock using
 * compare-and-swap writes so concurrent edits are never overwritten.
 */
export async function applyUnmarkedTaskSectionRepair(
	fs: FileSystem,
	plan: UnmarkedSectionRepairPlan,
): Promise<UnmarkedSectionRepairResult> {
	const repairedFiles: UnmarkedSectionFileReport[] = [];
	for (const file of plan.repairableFiles) {
		if (file.after === undefined) continue;
		const after = file.after;
		const write = async () => {
			const current = await readFile(file.path).catch(() => null);
			if (!current?.equals(Buffer.from(file.before))) {
				throw new Error(
					`Unmarked section file ${file.projectPath} changed after the preview. Run 'devkit doctor' again before repairing.`,
				);
			}
			const label = `${file.kind === "draft" ? "Draft" : "Task"} ${file.id}`;
			await fs.writeRecordIfUnchanged(file.path, file.before, after, label);
		};
		if (file.kind === "draft") {
			const canonicalId = extractDraftIdFromFilename(basename(file.path));
			if (!canonicalId) throw new Error(`Cannot identify draft at ${file.path}`);
			await fs.withDraftLock({ filePath: file.path, canonicalId }, write);
		} else {
			await fs.withTaskLock({ id: file.id, filePath: file.path }, write);
		}
		repairedFiles.push(file);
	}
	return { repairedFiles };
}
