import type { Command } from "commander";
import blessed from "neo-neo-bblessed";
import { addHelpSchema, decisionStatusType } from "../../../app/cli/help-schema.ts";
import {
	decisionListJson,
	decisionSearchJson,
	decisionViewJson,
	documentListJson,
	documentSearchJson,
	documentViewJson,
	printJson,
	toDecisionSearchResultJson,
	toDecisionSummaryJson,
	toDocumentSearchResultJson,
	toDocumentSummaryJson,
} from "../../../app/cli/json-output.ts";
import {
	formatDecisionListRow,
	formatDecisionSearchRow,
	formatDocumentListRow,
	formatDocumentSearchRow,
} from "../../../app/cli/list-row-plain-text.ts";
import {
	createMultiValueAccumulator,
	getReadOutputMode,
	isPlainRequested,
	labelOptionValues,
	olderLabelsSpelling,
	REVISION_FLAG,
	REVISION_HELP,
	REVISION_NOTE,
	readRevision,
	resolveListOutput,
	shouldAutoPlain,
} from "../../../app/cli/options.ts";
import { openSelectedRecords, requireRuntimeCwd } from "../../../app/cli/project.ts";
import type { Core } from "../../../app/index.ts";
import { findDevKitContext } from "../../../infrastructure/storage/find-devkit-root.ts";
import { matchesLabelFilter } from "../../../shared/label-filter.ts";
import { parseClearableStringList, parseDelimitedStringList } from "../../../shared/list-values.ts";
import {
	addListWindowOptions,
	printListWindow,
	quoteShellArgument,
	selectListWindow,
} from "../../../shared/list-window.ts";
import { genericSelectList } from "../../../shared/tui/components/generic-list.ts";
import { viewMarkdownDocument } from "../../../shared/tui/markdown-document.ts";
import { scrollableViewer } from "../../../shared/tui/tui.ts";
import { formatDecisionPlainText } from "../../decisions/cli/decision-plain-text.ts";
import type { DecisionUpdateInput } from "../../decisions/types/decisions.ts";
import { documentSelector } from "../../documents/domain/document-id.ts";
import type { DecisionSearchResult, DocumentSearchResult, SearchResult } from "../../search/types/search.ts";
import {
	commandWorkspaceRead,
	resolveSuperprojectDecisionForView,
	resolveSuperprojectDocumentForView,
	runSuperprojectDecisionList,
	runSuperprojectDecisionSearch,
	runSuperprojectDocumentList,
	runSuperprojectDocumentSearch,
} from "../../workspaces/cli/subproject-read.ts";
import { resolveWorkspaceTarget } from "../../workspaces/cli/workspace.ts";
import { multipleProjectsMessage } from "../../workspaces/services/superproject-queries.ts";
import {
	demoteWorkspaceDecision,
	demoteWorkspaceDocument,
	promoteWorkspaceDecision,
	promoteWorkspaceDocument,
} from "../../workspaces/services/workspace-records.ts";
import {
	CONTENT_RECORD_WORDS,
	describeContentRecordChange,
	describeContentRecordDeletion,
} from "../domain/content-changes.ts";
import type { ContentRecordKind } from "../types/records.ts";

const DOCUMENT_SEARCH_QUERY_MAX_LENGTH = 200;
const DOCUMENT_SEARCH_LIMIT_MAX = 100;
function parseDocumentSearchLimit(value: unknown): number | undefined | null {
	if (value === undefined) {
		return undefined;
	}
	const rawValue = String(value).trim();
	const parsed = Number(rawValue);
	if (rawValue.length === 0 || !Number.isInteger(parsed) || parsed < 1 || parsed > DOCUMENT_SEARCH_LIMIT_MAX) {
		console.error(
			`Invalid limit: ${rawValue || "(empty)"}. Limit must be an integer between 1 and ${DOCUMENT_SEARCH_LIMIT_MAX}.`,
		);
		process.exitCode = 1;
		return null;
	}
	return parsed;
}

function printRecordSearchResults<T>(
	results: T[],
	query: string,
	kind: "Documents" | "Decisions",
	format: (result: T) => string,
): void {
	if (!results.length) {
		console.log(`No ${kind.toLowerCase()} found for "${query}".`);
		return;
	}
	console.log(`${kind}:`);
	for (const result of results) console.log(`  ${format(result)}`);
}

export function registerRecordCommands(parent: Command) {
	const docCmd = parent.command("doc").description("maintain reusable project guides, specifications, and conventions");
	const decisionCmd = parent.command("decision").description("record project decisions that guide future work");
	// Record moves run from the workspace. The selector names the source or destination.
	function moveExample(command: string) {
		return () => {
			const project: string | undefined = parent.opts().project;
			const child = project && project !== "." ? quoteShellArgument(project) : "shop-fe";
			return `devkit --project ${child} ${command}`;
		};
	}

	const movedLinksNote =
		"DevKit updates links in the workspace checkouts. A link like .::doc-2 points to the workspace root and api::decision-3 points to the api project. Use --project . or --project api with the local ID to open it.";

	addHelpSchema(decisionCmd.command("promote <decisionId>"), {
		arguments: [
			{
				name: "decisionId",
				description: "Decision ID in the source project to move up to this workspace",
			},
		],
		notes: ["Pass the global --project <project> option to name the source project.", movedLinksNote],
		examples: [moveExample("decision promote decision-1")],
	})
		.description("move a project decision up into this workspace")
		.action(async (decisionId: string) => {
			const project = parent.opts().project;
			if (typeof project !== "string" || !project.trim() || project.trim() === ".") {
				throw new Error("Pass --project <project> to name the source project.");
			}
			const decision = await promoteWorkspaceDecision(await resolveWorkspaceTarget(), project, decisionId);
			console.log(`Promoted ${project}/${decisionId} to workspace as ${decision.id}.`);
		});

	addHelpSchema(decisionCmd.command("demote <decisionId>"), {
		arguments: [
			{
				name: "decisionId",
				description: "Workspace decision ID to move down into a workspace project",
			},
		],
		notes: [
			"Defaults to source_project when previously promoted; otherwise pass the global --project <project> option.",
			movedLinksNote,
		],
		examples: ["devkit decision demote decision-1", moveExample("decision demote decision-1")],
	})
		.description("move a workspace decision down into a workspace project")
		.action(async (decisionId: string) => {
			const project = parent.opts().project;
			if (project === ".") {
				throw new Error("Pass a child workspace project with --project <project>, not --project .");
			}
			const result = await demoteWorkspaceDecision(
				await resolveWorkspaceTarget(),
				decisionId,
				typeof project === "string" && project.trim() ? project : undefined,
			);
			console.log(`Demoted ${decisionId} to ${result.projectId}/${result.decision.id}.`);
		});

	addHelpSchema(docCmd.command("promote <docId>"), {
		arguments: [
			{
				name: "docId",
				description: "Managed document ID in the source project to move up to this workspace",
			},
		],
		notes: [
			"Pass the global --project <project> option to name the source project. Exclusively referenced devkit/assets files move with the document.",
			movedLinksNote,
		],
		examples: [moveExample("doc promote doc-1")],
	})
		.description("move a project document up into this workspace")
		.action(async (docId: string) => {
			const project = parent.opts().project;
			if (typeof project !== "string" || !project.trim() || project.trim() === ".") {
				throw new Error("Pass --project <project> to name the source project.");
			}
			const document = await promoteWorkspaceDocument(await resolveWorkspaceTarget(), project, docId);
			console.log(`Promoted ${project}/${docId} to workspace as ${document.id}.`);
		});

	addHelpSchema(docCmd.command("demote <docId>"), {
		arguments: [
			{
				name: "docId",
				description: "Workspace managed document ID to move down into a workspace project",
			},
		],
		notes: [
			"Defaults to source_project when previously promoted; otherwise pass the global --project <project> option.",
			movedLinksNote,
		],
		examples: ["devkit doc demote doc-1", moveExample("doc demote doc-1")],
	})
		.description("move a workspace document down into a workspace project")
		.action(async (docId: string) => {
			const project = parent.opts().project;
			if (project === ".") {
				throw new Error("Pass a child workspace project with --project <project>, not --project .");
			}
			const result = await demoteWorkspaceDocument(
				await resolveWorkspaceTarget(),
				docId,
				typeof project === "string" && project.trim() ? project : undefined,
			);
			console.log(`Demoted ${docId} to ${result.projectId}/${result.document.id}.`);
		});

	addHelpSchema(docCmd.command("create <title>"), {
		arguments: [{ name: "title", description: "Document title" }],
		markdownFlag: "content",
		examples: [
			'devkit doc create "How to add an export" -p guides -l guide -c "Define the columns and add a sample file."',
		],
	})
		.description("write guidance others can reuse across tasks")
		.option("-p, --path <path>", "subdirectory under devkit/docs (absolute paths, hidden folders and .. are rejected)")
		.option(
			"-l, --label <labels>",
			"set document labels (comma-separated or repeatable)",
			createMultiValueAccumulator(),
		)
		.addOption(olderLabelsSpelling())
		.option("-c, --content <content>", "initial Markdown body")
		// Accepted so agent guidance that always passes --plain works; create output is already plain text.
		.option("--plain", "use plain text output")
		.action(async (title: string, options) => {
			const core = await openSelectedRecords();
			const document = await core.createDocumentFromInput({
				title: title as string,
				path: options.path,
				content: typeof options.content === "string" ? options.content : "",
				labels: parseClearableStringList(labelOptionValues(options)),
			});
			console.log(`Created document ${document.id}`);
			if (document.path) {
				console.log(`Path: ${core.filesystem.devkitDirName}/docs/${document.path}`);
			}
		});

	addHelpSchema(docCmd.command("edit <docId>"), {
		arguments: [
			{
				name: "docId",
				description: "Document ID (e.g. doc-1) or docs-relative Markdown path prefixed with ./",
			},
		],
		markdownFlag: "content",
		notes: [
			REVISION_NOTE,
			"Managed documents also support --label, --add-label, --remove-label and moving with --path. Blank label values reject the edit. Use --clear-labels to remove all labels.",
		],
		examples: [
			'devkit doc edit doc-1 --content "Updated markdown"',
			'devkit doc edit ./guides/README.md --title "Guide"',
			"devkit doc edit doc-1 -p guides --add-label runbook",
		],
	})
		.description("edit a document")
		.option(REVISION_FLAG, REVISION_HELP, readRevision)
		.option("--title <title>", "update document title")
		.option("--content <content>", "replace the body with nonblank Markdown")
		.option("--clear-content", "erase the document body, cannot be combined with --content")
		.option(
			"-p, --path <path>",
			"move document under a docs-relative path (absolute paths, hidden folders and .. are rejected)",
		)
		.option("-l, --label <labels>", "replace all labels", createMultiValueAccumulator())
		.option("--add-label <labels>", "add labels without replacing others", createMultiValueAccumulator())
		.option("--remove-label <labels>", "remove specific labels", createMultiValueAccumulator())
		.option("--clear-labels", "remove all labels")
		.option("--plain", "use plain text output")
		.action(async (docId: string, options) => {
			const core = await openSelectedRecords();
			const document = await core.updateDocumentFromInput({
				id: docId,
				title: options.title,
				content: options.content,
				clearContent: options.clearContent,
				path: options.path,
				labels: options.clearLabels ? [] : parseDelimitedStringList(options.label),
				addLabels: parseDelimitedStringList(options.addLabel),
				removeLabels: parseDelimitedStringList(options.removeLabel),
				expectedRevision: options.revision,
			});

			console.log(`Updated document ${documentSelector(document)}`);
			console.log(`Revision: ${document.revision}`);
			if (document.path) {
				console.log(`Path: ${core.filesystem.devkitDirName}/docs/${document.path}`);
			}
		});

	addHelpSchema(docCmd.command("exclude <docId>"), {
		arguments: [{ name: "docId", description: "Document ID or docs-relative Markdown path prefixed with ./" }],
		notes: ["Sets exclude-from-devkit: true in YAML frontmatter. Existing IDs stay reserved."],
		examples: ["devkit doc exclude ./README.md", "devkit doc exclude ./README.md --undo"],
	})
		.description("hide a Markdown file from Docs, search and automatic ID assignment")
		.option("--undo", "remove the marker and show the file again")
		.action(async (docId: string, options) => {
			const core = await openSelectedRecords();
			const document = await core.setDocumentExcluded(docId, !options.undo);
			console.log(`${options.undo ? "Included" : "Excluded"} document ${documentSelector(document)}`);
		});

	addHelpSchema(docCmd.command("adopt [filePath]"), {
		arguments: [
			{
				name: "filePath",
				description: "Ordinary Markdown file under devkit/docs (for example ./guides/README.md)",
			},
		],
		notes: [
			"Adds a doc-N ID in frontmatter and keeps the filename, existing metadata and Markdown.",
			"Use --all to review pending documents. Confirm the preview to assign IDs and enable automatic IDs in writable sessions.",
		],
		examples: [
			"devkit doc adopt --all",
			"devkit doc adopt ./guides/README.md",
			'devkit doc adopt ./notes.md --title "Architecture" -l guide',
		],
	})
		.description("adopt an ordinary Markdown file in docs as an ID-managed document")
		.option("--all", "preview documents without IDs in the current checkout")
		.option("--confirm <revision>", "apply the reviewed --all selection and enable automatic IDs")
		.option("--title <title>", "set adopted document title")
		.option(
			"-l, --label <labels>",
			"set document labels (comma-separated or repeatable)",
			createMultiValueAccumulator(),
		)
		.addOption(olderLabelsSpelling())
		.option("--plain", "use plain text output")
		.action(async (filePath: string | undefined, options) => {
			const core = await openSelectedRecords();
			const labels = parseClearableStringList(labelOptionValues(options));
			if (options.all) {
				if (filePath || options.title !== undefined || labels !== undefined)
					throw new Error("Use --all on its own or with --confirm.");
				if (options.confirm) {
					const documents = await core.adoptPendingDocuments(options.confirm);
					for (const doc of documents) console.log(`${doc.path} → ${doc.id}`);
					console.log(`Assigned ${documents.length} IDs. Automatic document IDs are enabled.`);
					return;
				}
				const plan = await core.previewDocumentAdoption();
				for (const { document } of plan.files) console.log(document.path);
				console.log(
					`${plan.files.length} files will receive IDs in place. Future files will receive IDs in writable sessions.`,
				);
				console.log(`To confirm, repeat the command with --confirm ${plan.revision}`);
				return;
			}
			if (!filePath || options.confirm !== undefined)
				throw new Error("Provide a file path or use --all to preview documents.");
			const document = await core.adoptDocument(filePath, { title: options.title, labels });
			console.log(`Adopted document ${document.id}`);
			if (document.path) {
				console.log(`Path: ${core.filesystem.devkitDirName}/docs/${document.path}`);
			}
		});

	/**
	 * The action of `doc archive|restore|delete` and `decision archive|restore|delete`: runs the core
	 * operation for the kind and prints the lines core describes for the change. An ID that no record
	 * of the kind claims is answered with the kind's not-found message.
	 */
	async function changeContentRecord(
		kind: ContentRecordKind,
		operation: "archive" | "restore" | "delete",
		id: string,
	): Promise<void> {
		const core = await openSelectedRecords();
		let lines: string[] | null;
		if (operation === "delete") {
			const result = await core.deleteContentRecord(kind, id);
			lines = result && describeContentRecordDeletion(kind, result);
		} else {
			const result =
				operation === "archive" ? await core.archiveContentRecord(kind, id) : await core.restoreContentRecord(kind, id);
			lines = result && describeContentRecordChange(kind, operation, result);
		}
		if (!lines) {
			throw new Error(CONTENT_RECORD_WORDS[kind].notFound(id));
		}
		for (const line of lines) {
			console.log(line);
		}
	}

	addHelpSchema(docCmd.command("archive <docId>"), {
		arguments: [{ name: "docId", description: "Document ID to archive" }],
		notes: [
			"Moves the file unchanged to devkit/archive/docs. Its ID stays reserved; the document stays viewable with 'doc view' as read-only and leaves list/search.",
		],
		examples: ["devkit doc archive doc-1"],
	})
		.description("move a document into the archive, keeping its ID reserved")
		.action((docId: string) => changeContentRecord("document", "archive", docId));

	addHelpSchema(docCmd.command("restore <docId>"), {
		arguments: [{ name: "docId", description: "Archived document ID to restore" }],
		notes: ["Moves the archived file back to devkit/docs without replacing any existing file at that path."],
		examples: ["devkit doc restore doc-1"],
	})
		.description("move an archived document back to the docs folder")
		.action((docId: string) => changeContentRecord("document", "restore", docId));

	addHelpSchema(docCmd.command("delete <docId>"), {
		arguments: [{ name: "docId", description: "Archived document ID to delete permanently" }],
		notes: [
			"Requires the document to be archived first ('devkit doc archive'). Permanently deletes the file without prompting and releases the ID when unused across branches.",
			"Removes the document from the documentation and references of tasks and drafts that name it by ID or path, including 'project::doc-1' entries in other workspace projects, and prints them. Links written in bodies stay.",
		],
		examples: ["devkit doc archive doc-1", "devkit doc delete doc-1"],
	})
		.description("permanently delete an archived document, releasing its ID")
		.action((docId: string) => changeContentRecord("document", "delete", docId));

	async function showDocument(core: Core, selector: string, plain: boolean): Promise<boolean> {
		const document = await core.getDocument(selector);
		if (!document) return false;
		if (document.kind === "file" && !document.recordSource && !plain) {
			await viewMarkdownDocument(document, (changes) =>
				core.updateDocumentFromInput({ id: document.path, selectorKind: "file", ...changes }),
			);
			return true;
		}
		const content = await core.getDocumentViewText(document);
		if (content === null) return false;
		if (plain) {
			console.log(content);
			// stdout is the exact file, so that it can be saved or piped. The revision is not a part of the file.
			console.error(`Revision: ${document.revision}`);
		} else await scrollableViewer(content);
		return true;
	}

	const docListCommand = addHelpSchema(docCmd.command("list"), {
		examples: [
			"devkit doc list --plain",
			"devkit doc list --labels guide --plain",
			"devkit doc list --json",
			"devkit doc list --archived --plain",
			"devkit doc list --max-count 20 --plain",
		],
	}).description("list documents");
	addListWindowOptions(docListCommand)
		.option("--archived", "list archived documents instead of active ones")
		.option(
			"-l, --labels <labels>",
			"filter by labels, requiring every listed label (repeatable or comma-separated)",
			createMultiValueAccumulator(),
		)
		.option("--search <query>", "filter documents by text in selector, title, labels, or content")
		.option("--plain", "use plain text output instead of interactive UI")
		.option("--json", "print versioned machine-readable JSON output")
		.action(async (options) => {
			const listOutput = await resolveListOutput(
				{ ...options, ...(options.json ? {} : { plain: isPlainRequested(options) }) },
				docListCommand,
			);
			if (!listOutput) return;
			const initialContext = await findDevKitContext(await requireRuntimeCwd());
			if (initialContext?.kind === "workspace") {
				await runSuperprojectDocumentList(initialContext.root, options, listOutput);
				return;
			}
			const { outputMode, listWindow } = listOutput;
			const core = await openSelectedRecords();
			let docs = options.archived ? await core.listArchivedDocuments() : await core.listDocuments();
			const wantedLabels = parseDelimitedStringList(options.labels) ?? [];
			if (wantedLabels.length > 0) {
				docs = docs.filter((doc) => matchesLabelFilter(doc.labels, wantedLabels, "all"));
			}
			const searchNeedle = typeof options.search === "string" ? options.search.trim().toLowerCase() : "";
			if (searchNeedle) {
				docs = docs.filter((doc) =>
					[documentSelector(doc), doc.title, ...(doc.labels ?? []), doc.rawContent ?? ""]
						.join(" ")
						.toLowerCase()
						.includes(searchNeedle),
				);
			}

			if (outputMode === "json") {
				const page = selectListWindow(docs, listWindow);
				const docsDir = options.archived ? core.filesystem.archiveDocsDir : core.filesystem.docsDir;
				const entries = page.items.map((doc) => toDocumentSummaryJson(doc, core.filesystem.rootDir, docsDir));
				printJson(documentListJson(entries, page));
				return;
			}

			// Plain text output for non-interactive environments
			if (outputMode !== "interactive" || docs.length === 0) {
				printListWindow(docs, listWindow, (windowDocs) => {
					if (windowDocs.length === 0) console.log("No docs found.");
					for (const d of windowDocs) {
						console.log(formatDocumentListRow(d));
					}
				});
				return;
			}

			// Interactive UI
			const selected = await genericSelectList("Select a document", docs, {
				itemRenderer: (doc) => blessed.helpers.escape(formatDocumentListRow(doc)),
			});
			if (selected) await showDocument(core, documentSelector(selected), false);
		});

	const docSearchCommand = addHelpSchema(docCmd.command("search <query>"), {
		arguments: [{ name: "query", description: "Search text (1-200 characters)" }],
		examples: [
			'devkit doc search "architecture"',
			'devkit doc search "architecture" --json',
			'devkit doc search "runbook" --limit 5',
			'devkit doc search "runbook" --max-count 5 --skip 5',
		],
	}).option("-l, --limit <number>", `limit results returned (1-${DOCUMENT_SEARCH_LIMIT_MAX})`);
	addListWindowOptions(docSearchCommand)
		.option("--plain", "use plain text output")
		.option("--json", "print versioned machine-readable JSON output")
		.description("search documents using the shared fuzzy index")
		.action(async (query: string, options) => {
			const normalizedQuery = query.trim();
			if (normalizedQuery.length === 0) {
				console.error('Query is required. Provide non-empty text, for example: devkit doc search "architecture"');
				process.exitCode = 1;
				return;
			}
			if (normalizedQuery.length > DOCUMENT_SEARCH_QUERY_MAX_LENGTH) {
				console.error(`Query must be ${DOCUMENT_SEARCH_QUERY_MAX_LENGTH} characters or fewer.`);
				process.exitCode = 1;
				return;
			}

			const limit = parseDocumentSearchLimit(options.limit);
			if (limit === null) {
				return;
			}
			const listOutput = await resolveListOutput(options, docSearchCommand, { alwaysText: true });
			if (!listOutput) return;
			const initialContext = await findDevKitContext(await requireRuntimeCwd());
			if (initialContext?.kind === "workspace") {
				await runSuperprojectDocumentSearch(initialContext.root, normalizedQuery, { limit }, listOutput);
				return;
			}
			const { outputMode, listWindow } = listOutput;

			const core = await openSelectedRecords();
			const results = (
				await core.searchRecords({
					query: normalizedQuery,
					limit,
					types: ["document"],
				})
			).filter(isDocumentSearchResult);

			if (outputMode === "json") {
				const page = selectListWindow(results, listWindow);
				const { rootDir, docsDir } = core.filesystem;
				const entries = page.items.map((result) => toDocumentSearchResultJson(result, rootDir, docsDir));
				printJson(documentSearchJson(entries, page));
				return;
			}

			printListWindow(results, listWindow, (windowResults) =>
				printRecordSearchResults(windowResults, normalizedQuery, "Documents", formatDocumentSearchRow),
			);
		});

	// Document view command
	addHelpSchema(docCmd.command("view <docId>"), {
		arguments: [
			{
				name: "docId",
				description: "Document ID (e.g. doc-1) or docs-relative Markdown path prefixed with ./",
			},
		],
		examples: ["devkit doc view doc-1", "devkit doc view doc-1 --json", "devkit doc view ./guides/README.md --plain"],
	})
		.description("view a document")
		.option("--plain", "use plain text output instead of interactive UI")
		.option("--json", "print versioned machine-readable JSON output")
		.action(async (docId: string, options) => {
			if (options.plain && options.json) {
				getReadOutputMode(options);
				return;
			}
			try {
				const initialContext = await findDevKitContext(await requireRuntimeCwd());
				if (initialContext?.kind === "workspace") {
					const resolved = await resolveSuperprojectDocumentForView(commandWorkspaceRead(initialContext.root), docId);
					if (resolved.kind === "not-found") {
						console.error(`Document ${docId} not found across workspace projects.`);
						process.exitCode = 1;
						return;
					}
					if (resolved.kind === "ambiguous") {
						console.error(multipleProjectsMessage(`Document ${docId}`, resolved.subprojects));
						process.exitCode = 1;
						return;
					}
					if (options.json) {
						const detail = await resolved.core.getDocumentDetail(docId);
						if (!detail) {
							console.error(`Document ${docId} not found across workspace projects.`);
							process.exitCode = 1;
							return;
						}
						const docsDir = detail.document.archived
							? resolved.core.filesystem.archiveDocsDir
							: resolved.core.filesystem.docsDir;
						printJson({
							project: resolved.scope.id,
							treePath: resolved.scope.treePath,
							projectName: resolved.projectName,
							...documentViewJson(detail, resolved.scope.root, docsDir),
						});
						return;
					}
					await showDocument(resolved.core, docId, isPlainRequested(options) || shouldAutoPlain);
					return;
				}

				const core = await openSelectedRecords();
				if (options.json) {
					const detail = await core.getDocumentDetail(docId);
					if (!detail) {
						console.error(`Document ${docId} not found.`);
						process.exitCode = 1;
						return;
					}
					const docsDir = detail.document.archived ? core.filesystem.archiveDocsDir : core.filesystem.docsDir;
					printJson(documentViewJson(detail, core.filesystem.rootDir, docsDir));
					return;
				}
				if (!(await showDocument(core, docId, isPlainRequested(options) || shouldAutoPlain))) {
					console.error(`Document ${docId} not found.`);
					process.exitCode = 1;
				}
			} catch (error) {
				process.exitCode = 1;
				console.error(error instanceof Error ? error.message : String(error));
			}
		});

	function addDecisionSectionOptions(command: Command): Command {
		return command
			.option("--context <text>", "replace Context section; empty text clears it")
			.option("--decision <text>", "replace Decision section; empty text clears it")
			.option("--consequences <text>", "replace Consequences section; empty text clears it")
			.option("--alternatives <text>", "replace Alternatives section; empty text clears it");
	}

	addDecisionSectionOptions(
		addHelpSchema(decisionCmd.command("create <title>"), {
			arguments: [{ name: "title", description: "Decision title" }],
			options: [
				{
					flag: "--status",
					description: () => `set decision status: ${decisionStatusType()} (defaults to proposed when configured)`,
				},
			],
			markdownFlag: "context",
			notes: [
				"Keep task-specific choices in Questions and Answers with 'task ask' and 'task answer'.",
				"Mark a project decision accepted only after approval.",
			],
			examples: [
				'devkit decision create "Use UTC for all exports" --context "Teams compare files across time zones" --decision "Write every export timestamp in UTC"',
			],
		}),
	)
		.description("record a project decision and its rationale")
		.option("-s, --status <status>", "set decision status")
		.option("--plain", "use plain text output")
		.action(async (title: string, options) => {
			const core = await openSelectedRecords();
			const decision = await core.createDecisionFromInput({
				title,
				status: options.status,
				context: options.context,
				decision: options.decision,
				consequences: options.consequences,
				alternatives: options.alternatives,
			});
			console.log(`Created decision ${decision.id}`);
		});

	addDecisionSectionOptions(
		addHelpSchema(decisionCmd.command("edit <decisionId>"), {
			arguments: [{ name: "decisionId", description: "Decision ID to update" }],
			options: [
				{
					flag: "--status",
					description: () => `set decision status: ${decisionStatusType()}`,
				},
			],
			markdownFlag: "context",
			examples: [
				'devkit decision edit decision-1 -t "Revised choice" --context "New context" --alternatives ""',
				"devkit decision edit decision-1 -s superseded --superseded-by decision-2",
				'devkit decision edit decision-1 --superseded-by ""',
			],
			notes: [REVISION_NOTE],
		}),
	)
		.description("edit decision content, title, status or replacement link")
		.option(REVISION_FLAG, REVISION_HELP, readRevision)
		.option("-t, --title <title>", "set decision title")
		.option("-s, --status <status>", "set decision status")
		.option("--superseded-by <id>", "set the replacing decision; pass an empty value to clear")
		.option("--plain", "use plain text output")
		.action(async (decisionId: string, options) => {
			const input: DecisionUpdateInput = {
				title: options.title,
				status: options.status,
				supersededBy: options.supersededBy,
				context: options.context,
				decision: options.decision,
				consequences: options.consequences,
				alternatives: options.alternatives,
			};
			if (!Object.values(input).some((value) => value !== undefined)) {
				console.error(
					'Provide at least one edit field. For example: devkit decision edit decision-1 --context "New context"',
				);
				process.exitCode = 1;
				return;
			}
			const core = await openSelectedRecords();
			const decision = await core.updateDecisionFromInput(decisionId, {
				...input,
				expectedRevision: options.revision,
			});
			console.log(`Updated decision ${decision.id}`);
			console.log(`Revision: ${decision.revision}`);
		});

	addHelpSchema(decisionCmd.command("accept <decisionId>"), {
		arguments: [{ name: "decisionId", description: "Decision ID to mark accepted" }],
		notes: ["Transitions the decision to accepted status and clears any superseded_by link."],
		examples: ["devkit decision accept decision-1"],
	})
		.description("transition an active decision to accepted")
		.option("--plain", "use plain text output")
		.action(async (decisionId: string) => {
			const core = await openSelectedRecords();
			const decision = await core.acceptDecision(decisionId);
			console.log(`Accepted decision ${decision.id}`);
		});

	addHelpSchema(decisionCmd.command("reject <decisionId>"), {
		arguments: [{ name: "decisionId", description: "Decision ID to mark rejected" }],
		notes: ["Transitions the decision to rejected status and clears any superseded_by link."],
		examples: ["devkit decision reject decision-1"],
	})
		.description("transition an active decision to rejected")
		.option("--plain", "use plain text output")
		.action(async (decisionId: string) => {
			const core = await openSelectedRecords();
			const decision = await core.rejectDecision(decisionId);
			console.log(`Rejected decision ${decision.id}`);
		});

	addDecisionSectionOptions(
		addHelpSchema(decisionCmd.command("supersede <decisionId> [newTitle]"), {
			arguments: [
				{ name: "decisionId", description: "Decision ID being superseded" },
				{
					name: "newTitle",
					description: "Title of a new replacement decision to create atomically (mutually exclusive with --with)",
				},
			],
			options: [
				{
					flag: "--status",
					description: () =>
						`status for a newly created replacement decision: ${decisionStatusType()} (defaults to accepted when configured)`,
				},
			],
			markdownFlag: "decision",
			notes: [
				"Pass either --with <existingDecisionId> or a newTitle (with optional section flags) to link and mark the target decision superseded atomically.",
			],
			examples: [
				"devkit decision supersede decision-1 --with decision-2",
				'devkit decision supersede decision-1 "Use SQLite for embedded mode" --decision "Use SQLite"',
			],
		}),
	)
		.description("supersede a decision with an existing or newly created replacement decision")
		.option("--with <existingDecisionId>", "supersede with an existing decision ID")
		.option("-s, --status <status>", "status for newly created replacement decision")
		.option("--plain", "use plain text output")
		.action(async (decisionId: string, newTitle: string | undefined, options) => {
			const hasNewFields =
				options.status !== undefined ||
				options.context !== undefined ||
				options.decision !== undefined ||
				options.consequences !== undefined ||
				options.alternatives !== undefined;
			if (options.with !== undefined && (newTitle !== undefined || hasNewFields)) {
				console.error(
					"Choose either --with <existingDecisionId> or a new replacement title and section flags, not both.",
				);
				process.exitCode = 1;
				return;
			}
			if (options.with === undefined && !newTitle?.trim()) {
				console.error(
					"Provide either --with <existingDecisionId> or a new replacement title. For example: devkit decision supersede decision-1 --with decision-2",
				);
				process.exitCode = 1;
				return;
			}
			const core = await openSelectedRecords();
			const result =
				options.with !== undefined
					? await core.supersedeDecision(decisionId, { existingId: String(options.with) })
					: await core.supersedeDecision(decisionId, {
							title: String(newTitle),
							status: options.status,
							context: options.context,
							decision: options.decision,
							consequences: options.consequences,
							alternatives: options.alternatives,
						});
			console.log(
				`Superseded decision ${result.superseded.id} with ${result.successor.id}${result.createdSuccessor ? " (created)" : ""}`,
			);
		});

	addHelpSchema(decisionCmd.command("view <decisionId>"), {
		arguments: [{ name: "decisionId", description: "Active or archived decision ID to display" }],
		examples: ["devkit decision view decision-1 --plain", "devkit decision view decision-1 --json"],
	})
		.description("view an active or archived decision")
		.option("--plain", "use plain text output (the default)")
		.option("--json", "print versioned machine-readable JSON output")
		.action(async (decisionId: string, options) => {
			const mode = getReadOutputMode(options);
			if (!mode) return;
			const initialContext = await findDevKitContext(await requireRuntimeCwd());
			if (initialContext?.kind === "workspace") {
				const resolved = await resolveSuperprojectDecisionForView(
					commandWorkspaceRead(initialContext.root),
					decisionId,
				);
				if (resolved.kind === "not-found") {
					console.error(`Decision ${decisionId} not found across workspace projects.`);
					process.exitCode = 1;
					return;
				}
				if (resolved.kind === "ambiguous") {
					console.error(multipleProjectsMessage(`Decision ${decisionId}`, resolved.subprojects));
					process.exitCode = 1;
					return;
				}
				const detail = (await resolved.core.getDecisionDetail(resolved.decision.id)) ?? resolved.decision;
				if (mode === "json") {
					printJson({
						project: resolved.scope.id,
						treePath: resolved.scope.treePath,
						projectName: resolved.projectName,
						...decisionViewJson(detail),
					});
				} else {
					console.log(formatDecisionPlainText(detail, { showRevision: true }));
				}
				return;
			}
			const core = await openSelectedRecords();
			const detail = await core.getDecisionDetail(decisionId);
			if (!detail) {
				console.error(`Decision ${decisionId} not found.`);
				process.exitCode = 1;
				return;
			}
			if (mode === "json") printJson(decisionViewJson(detail));
			else console.log(formatDecisionPlainText(detail, { showRevision: true }));
		});

	addHelpSchema(decisionCmd.command("archive <decisionId>"), {
		arguments: [{ name: "decisionId", description: "Decision ID to archive" }],
		notes: [
			"Moves the file unchanged to devkit/archive/decisions. Its ID stays reserved; the decision stays viewable with 'decision view' as read-only and leaves list/search.",
		],
		examples: ["devkit decision archive decision-1"],
	})
		.description("move a decision into the archive, keeping its ID reserved")
		.action((decisionId: string) => changeContentRecord("decision", "archive", decisionId));

	addHelpSchema(decisionCmd.command("restore <decisionId>"), {
		arguments: [{ name: "decisionId", description: "Archived decision ID to restore" }],
		notes: ["Moves the archived file back to devkit/decisions without replacing any existing file of that name."],
		examples: ["devkit decision restore decision-1"],
	})
		.description("move an archived decision back to the decisions folder")
		.action((decisionId: string) => changeContentRecord("decision", "restore", decisionId));

	addHelpSchema(decisionCmd.command("delete <decisionId>"), {
		arguments: [{ name: "decisionId", description: "Archived decision ID to delete permanently" }],
		notes: [
			"Requires the decision to be archived first ('devkit decision archive'). Permanently deletes the file without prompting and releases the ID when unused across branches.",
			"Removes the decision from the decisions, documentation and references of tasks and drafts that name it by ID or path, including 'project::decision-1' entries in other workspace projects, and from the superseded_by of decisions it replaced, which keep their status; prints them. Links written in bodies and the 'Decision:' line of answered questions stay.",
		],
		examples: ["devkit decision archive decision-1", "devkit decision delete decision-1"],
	})
		.description("permanently delete an archived decision, releasing its ID")
		.action((decisionId: string) => changeContentRecord("decision", "delete", decisionId));

	const decisionListCommand = addHelpSchema(decisionCmd.command("list"), {
		options: [
			{
				flag: "--status",
				description: () => `filter by decision status: ${decisionStatusType()} (repeatable or comma-separated)`,
			},
		],
		examples: [
			"devkit decision list --plain",
			"devkit decision list --json",
			"devkit decision list --archived --plain",
			"devkit decision list --max-count 20",
		],
	}).description("list decisions");
	addListWindowOptions(decisionListCommand)
		.option("--archived", "list archived decisions instead of active ones")
		.option(
			"-s, --status <status>",
			"filter by decision status (repeatable or comma-separated)",
			createMultiValueAccumulator(),
		)
		.option("--search <query>", "filter decisions by text in ID, title, status, or content")
		.option("--plain", "use plain text output")
		.option("--json", "print versioned machine-readable JSON output")
		.action(async (options) => {
			const listOutput = await resolveListOutput(options, decisionListCommand, { alwaysText: true });
			if (!listOutput) return;
			const initialContext = await findDevKitContext(await requireRuntimeCwd());
			if (initialContext?.kind === "workspace") {
				await runSuperprojectDecisionList(initialContext.root, options, listOutput);
				return;
			}
			const { outputMode, listWindow } = listOutput;
			const core = await openSelectedRecords();
			let decisions = options.archived ? await core.listArchivedDecisions() : await core.listDecisions();
			const wantedStatuses = (parseDelimitedStringList(options.status) ?? []).map((s) => s.toLowerCase());
			if (wantedStatuses.length > 0) {
				decisions = decisions.filter((dec) => wantedStatuses.includes(dec.status.trim().toLowerCase()));
			}
			const searchNeedle = typeof options.search === "string" ? options.search.trim().toLowerCase() : "";
			if (searchNeedle) {
				decisions = decisions.filter((dec) =>
					[
						dec.id,
						dec.title,
						dec.status,
						dec.context,
						dec.decision,
						dec.consequences,
						dec.alternatives ?? "",
						dec.rawContent,
					]
						.join(" ")
						.toLowerCase()
						.includes(searchNeedle),
				);
			}

			if (outputMode === "json") {
				const page = selectListWindow(decisions, listWindow);
				printJson(decisionListJson(page.items.map(toDecisionSummaryJson), page));
				return;
			}

			// Decisions have no interactive detail view, so text output covers plain and TTY runs.
			printListWindow(decisions, listWindow, (windowDecisions) => {
				if (windowDecisions.length === 0) console.log("No decisions found.");
				for (const decision of windowDecisions) {
					console.log(formatDecisionListRow(decision));
				}
			});
		});

	const decisionSearchCommand = addHelpSchema(decisionCmd.command("search <query>"), {
		arguments: [{ name: "query", description: "Search text (1-200 characters)" }],
		options: [
			{
				flag: "--status",
				description: () => `filter by decision status: ${decisionStatusType()} (repeatable or comma-separated)`,
			},
		],
		examples: [
			'devkit decision search "postgres"',
			'devkit decision search "postgres" --json',
			'devkit decision search "auth" -s accepted --limit 5',
		],
	})
		.option("-l, --limit <number>", `limit results returned (1-${DOCUMENT_SEARCH_LIMIT_MAX})`)
		.option(
			"-s, --status <status>",
			"filter by decision status (repeatable or comma-separated)",
			createMultiValueAccumulator(),
		);
	addListWindowOptions(decisionSearchCommand)
		.option("--plain", "use plain text output")
		.option("--json", "print versioned machine-readable JSON output")
		.description("search decisions using the shared fuzzy index")
		.action(async (query: string, options) => {
			const normalizedQuery = query.trim();
			if (normalizedQuery.length === 0) {
				console.error('Query is required. Provide non-empty text, for example: devkit decision search "postgres"');
				process.exitCode = 1;
				return;
			}
			if (normalizedQuery.length > DOCUMENT_SEARCH_QUERY_MAX_LENGTH) {
				console.error(`Query must be ${DOCUMENT_SEARCH_QUERY_MAX_LENGTH} characters or fewer.`);
				process.exitCode = 1;
				return;
			}

			const limit = parseDocumentSearchLimit(options.limit);
			if (limit === null) {
				return;
			}
			const listOutput = await resolveListOutput(options, decisionSearchCommand, { alwaysText: true });
			if (!listOutput) return;
			const initialContext = await findDevKitContext(await requireRuntimeCwd());
			if (initialContext?.kind === "workspace") {
				await runSuperprojectDecisionSearch(
					initialContext.root,
					normalizedQuery,
					{ limit, status: options.status },
					listOutput,
				);
				return;
			}
			const { outputMode, listWindow } = listOutput;
			const core = await openSelectedRecords();
			const wantedStatuses = (parseDelimitedStringList(options.status) ?? []).map((s) => s.toLowerCase());
			let results = (
				await core.searchRecords({
					query: normalizedQuery,
					types: ["decision"],
				})
			).filter(isDecisionSearchResult);
			if (wantedStatuses.length > 0) {
				results = results.filter((hit) => wantedStatuses.includes(hit.decision.status.trim().toLowerCase()));
			}
			if (limit !== undefined) {
				results = results.slice(0, limit);
			}

			if (outputMode === "json") {
				const page = selectListWindow(results, listWindow);
				printJson(decisionSearchJson(page.items.map(toDecisionSearchResultJson), page));
				return;
			}

			printListWindow(results, listWindow, (windowResults) =>
				printRecordSearchResults(windowResults, normalizedQuery, "Decisions", formatDecisionSearchRow),
			);
		});
}
function isDocumentSearchResult(result: SearchResult): result is DocumentSearchResult {
	return result.type === "document";
}

function isDecisionSearchResult(result: SearchResult): result is DecisionSearchResult {
	return result.type === "decision";
}
