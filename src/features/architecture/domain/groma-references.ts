import { existsSync } from "node:fs";
import { join } from "node:path";
import { queryReferences } from "@devkit/architecture/references";
import { GitOperations } from "../../../infrastructure/git/operations.ts";
import type { FileSystem } from "../../../infrastructure/storage/operations.ts";
import { classifyTaskReference, isBareName, type TaskReference } from "../../tasks/domain/task-references.ts";

export { hasArchitecture as directoryHasGroma } from "@devkit/architecture/references";

export function readTaskArchitecture(
	files: FileSystem,
	references: readonly string[],
	modifiedFiles?: readonly string[],
) {
	return queryReferences({
		root: files.rootDir,
		ids: references.filter(isBareName),
		cacheKey: files,
		modifiedFiles,
		sources: modifiedFiles ? references : undefined,
		readText: (path) => files.readProjectFileText(path),
		renamed: (paths) =>
			new GitOperations(files.rootDir, null, () => files.loadConfig()).renamedFiles(paths).catch(() => []),
	});
}

/** The kind of each of a task's references, after reading what the checkout holds under its bare names. */
export async function readTaskReferences(files: FileSystem, references: readonly string[]): Promise<TaskReference[]> {
	const { elements: savedElements, flows: savedFlows } = await readTaskArchitecture(files, references);
	const elements = savedElements.map(({ id, kind }) => ({ id, kind }));
	const flows = savedFlows.map((flow) => flow.id);
	const rootFiles = references.filter((value) => isBareName(value) && existsSync(join(files.rootDir, value)));
	return references.map((value) => classifyTaskReference(value, { elements, flows, rootFiles }));
}
