import { BranchTaskLoader } from "../features/tasks/services/task-loader.ts";
import { GitOperations } from "../infrastructure/git/operations.ts";
import { ContentReader } from "../infrastructure/storage/content-reader.ts";
import { FileSystem } from "../infrastructure/storage/operations.ts";
import { RecordIds } from "../infrastructure/storage/record-ids.ts";
import { DEFAULT_INIT_CONFIG, DEFAULT_STATUSES, DEVKIT_DATA_VERSION } from "../shared/constants/index.ts";

/** Bind all readers and writers to one project. Replace the entire binding when switching projects. */
export function openProjectStorage(projectRoot: string, recordsDirectory?: string) {
	const fs = new FileSystem(
		projectRoot,
		recordsDirectory
			? {
					directory: recordsDirectory,
					config: {
						projectName: "Workspace",
						dataVersion: DEVKIT_DATA_VERSION,
						statuses: [...DEFAULT_STATUSES],
						labels: [],
						dateFormat: "yyyy-mm-dd",
						filesystemOnly: true,
						remoteOperations: false,
						autoCommit: false,
						bypassGitHooks: false,
						checkActiveBranches: false,
						activeBranchDays: DEFAULT_INIT_CONFIG.activeBranchDays,
						autoOpenBrowser: false,
						defaultPort: 6420,
					},
				}
			: undefined,
	);
	const git = new GitOperations(
		fs.rootDir,
		null,
		() => fs.loadConfig(),
		() => fs.projectCheckoutRoot().catch(() => undefined),
	);
	const branchTaskLoader = new BranchTaskLoader(git);
	const recordIds = new RecordIds(fs, git);
	const contentReader = new ContentReader(fs, git);

	return { fs, git, branchTaskLoader, recordIds, contentReader };
}
export type ProjectStorage = ReturnType<typeof openProjectStorage>;
