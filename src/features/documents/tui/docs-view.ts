import { join } from "node:path";
import blessed from "neo-neo-bblessed";
import { documentBodyForDisplay } from "../../../infrastructure/markdown/document-title.ts";
import { createListModal, type InlineActionPill } from "../../../shared/tui/components/action-bar.ts";
import { formatShellKeyHints } from "../../../shared/tui/footer-content.ts";
import { getTuiTheme, tuiFg } from "../../../shared/tui/theme.ts";
import {
	createScopedKeyBinder,
	type MountedTabController,
	type ShellTabContext,
} from "../../../shared/tui/views/view-types.ts";
import {
	archiveFilters,
	copyRecordId,
	lifecyclePills,
	recordIncludes,
	recordLifecycleActions,
	searchRecords,
} from "../../records/tui/record-actions.ts";
import { createRecordPanes } from "../../records/tui/record-panes.ts";
import { openMultiSelectFilterPopup, textChoices } from "../../tasks/tui/filter-popup.ts";
import { documentKey as docSelector } from "../domain/document-id.ts";
import { resolveDocumentCapabilities } from "../domain/document-lifecycle.ts";
import type { Document } from "../types/documents.ts";

function docMatchesSearch(doc: Document, needle: string): boolean {
	return recordIncludes(needle, [
		docSelector(doc),
		doc.title,
		doc.path ?? "",
		...(doc.labels ?? []),
		doc.rawContent ?? "",
	]);
}

function formatDocMarkdown(doc: Document): string {
	const idTag = doc.kind === "file" ? `File: \`${doc.path}\`` : `**${doc.id}**`;
	const meta = [
		idTag,
		...(doc.path && doc.kind !== "file" ? [`Path: \`${doc.path}\``] : []),
		...(doc.labels?.length ? [`Labels: ${doc.labels.join(", ")}`] : []),
		...(doc.archived ? ["State: Archived"] : []),
	];
	const body = documentBodyForDisplay(doc).trimEnd() || "*Empty document.*";
	return `# ${doc.title}\n\n${meta.join(" · ")}\n\n---\n\n${body}`;
}

export async function mountDocsTab(
	ctx: ShellTabContext,
	options: { initialDocId?: string } = {},
): Promise<MountedTabController> {
	const theme = getTuiTheme();
	const keys = createScopedKeyBinder(ctx.screen, ctx.isOverlayOpen);

	let showArchived = false;
	let searchQuery = "";
	let labelFilter: string[] = [];
	let preferredSelector = options.initialDocId;

	const {
		leftPane,
		filterStrip,
		recordList: docList,
		actionStrip,
		reader,
		actionBar,
		beginLoad,
		mount,
	} = createRecordPanes(ctx, "docs");
	actionBar.setContent(
		` ${tuiFg("[Tab]", theme.accentText)}Next Tab | ${tuiFg("[V]", theme.accentText)}Active/Arch | ${tuiFg("[/]", theme.accentText)}Search | ${tuiFg("[L]", theme.accentText)}Labels | ${tuiFg("[N]", theme.accentText)}New Doc | ${tuiFg("[E]", theme.accentText)}Edit | ${tuiFg("[A/R/X]", theme.accentText)}Lifecycle | ${tuiFg("[Y]", theme.accentText)}Yank | ${formatShellKeyHints(theme)}`,
	);

	let visibleDocs: Document[] = [];
	let allAvailableLabels: string[] = [];

	const currentDoc = (): Document | undefined => visibleDocs[docList.selected ?? 0];

	const syncReader = () => {
		filterStrip.update([
			...archiveFilters(showArchived, (value) => {
				showArchived = value;
				void reload();
			}),
			{
				id: "search",
				shortcut: "/",
				label: searchQuery || "Search",
				tone: searchQuery ? "waiting" : "accent",
				onPress: () => void handleSearch(),
			},
			{
				id: "labels",
				shortcut: "L",
				label: labelFilter.length > 0 ? `Labels (${labelFilter.length})` : "Labels",
				tone: labelFilter.length > 0 ? "waiting" : "accent",
				onPress: () => void handleLabels(),
			},
		]);

		const selected = currentDoc();
		if (!selected) {
			actionStrip.update([{ id: "new", shortcut: "N", label: "New Doc", onPress: () => void handleCreate() }]);
			reader.setMarkdown(
				"*No documents match the current filter. Press **[N]** or click **[N]New Doc** to create one.*",
			);
			ctx.screen.render();
			return;
		}

		const caps = resolveDocumentCapabilities(selected);
		const pills: InlineActionPill[] = [{ id: "new", shortcut: "N", label: "New", onPress: () => void handleCreate() }];
		if (caps.canEdit)
			pills.push({ id: "edit", shortcut: "E", label: "Edit", active: true, onPress: () => void handleEdit() });
		if (caps.canAdopt)
			pills.push({ id: "adopt", shortcut: "P", label: "Adopt", tone: "success", onPress: () => void handleAdopt() });
		pills.push(...lifecyclePills(caps, actions, handleYank));
		actionStrip.update(pills);

		reader.setMarkdown(formatDocMarkdown(selected));
		reader.setScrollPerc?.(0);
		ctx.screen.render();
	};

	const reload = async () => {
		const isCurrent = beginLoad();
		const rawDocs = showArchived ? await ctx.core.listArchivedDocuments() : await ctx.core.listDocuments();
		if (!isCurrent()) return;
		const labelSet = new Set<string>();
		for (const d of rawDocs) {
			for (const l of d.labels ?? []) labelSet.add(l);
		}
		allAvailableLabels = [...labelSet].sort((a, b) => a.localeCompare(b));

		const needle = searchQuery.trim().toLowerCase();
		visibleDocs = rawDocs.filter((doc) => {
			if (needle && !docMatchesSearch(doc, needle)) return false;
			if (labelFilter.length > 0) {
				const docLabels = new Set((doc.labels ?? []).map((l) => l.toLowerCase()));
				if (!labelFilter.every((wanted) => docLabels.has(wanted.toLowerCase()))) return false;
			}
			return true;
		});

		leftPane.setLabel?.(` ${showArchived ? "Archived Docs" : "Docs"} (${visibleDocs.length}) `);
		if (visibleDocs.length === 0) {
			docList.setItems([` ${tuiFg("No matching documents.", theme.muted)}`]);
		} else {
			docList.setItems(
				visibleDocs.map((d) => {
					const sel = blessed.helpers.escape(docSelector(d));
					const title = blessed.helpers.escape(d.title);
					const labels = d.labels?.length
						? ` ${tuiFg(`[${blessed.helpers.escape(d.labels.join(", "))}]`, theme.waiting)}`
						: "";
					return ` ${tuiFg(sel, theme.accentText)} · {bold}${title}{/bold}${labels}`;
				}),
			);
			const idx = preferredSelector
				? visibleDocs.findIndex((d) => docSelector(d).toLowerCase() === preferredSelector?.toLowerCase())
				: 0;
			preferredSelector = undefined;
			docList.select(Math.max(0, idx));
		}
		syncReader();
	};

	const { run: runModal, isActive: modalActive } = createListModal(actionBar, theme.danger, docList, ctx.screen);

	const handleSearch = () =>
		runModal(() =>
			searchRecords(
				ctx.screen,
				"Search Documents",
				"Filter by ID, path, title, label, or body (blank to clear):",
				searchQuery,
				async (next) => {
					searchQuery = next;
					await reload();
				},
			),
		);

	const handleLabels = () =>
		runModal(async () => {
			if (allAvailableLabels.length === 0) {
				actionBar.showNotice(` ${tuiFg("No labels found on documents.", theme.muted)}`);
				return;
			}
			const chosen = await openMultiSelectFilterPopup({
				screen: ctx.screen,
				title: "Filter Docs by Label",
				choices: textChoices(allAvailableLabels),
				selectedValues: labelFilter,
			});
			if (chosen === null) return;
			labelFilter = chosen;
			await reload();
		});

	const handleCreate = () =>
		actions.handleCreate((id) => {
			showArchived = false;
			preferredSelector = id;
		});
	const handleEdit = () =>
		runModal(async () => {
			const selected = currentDoc();
			if (!selected || selected.recordSource || selected.archived) return;
			const filePath =
				selected.kind === "file"
					? join(ctx.core.filesystem.docsDir, selected.path)
					: ctx.core.filesystem.contentRecordFilePath("document", selected);
			await actions.handleEdit(filePath, docSelector(selected), () => {
				preferredSelector = docSelector(selected);
			});
		});

	const handleAdopt = () =>
		runModal(async () => {
			const selected = currentDoc();
			if (selected?.kind !== "file" || selected.recordSource) return;
			const adopted = await ctx.core.adoptDocument(selected.path);
			preferredSelector = adopted.id;
			ctx.onDataChanged?.();
			await reload();
			actionBar.showNotice(` ${tuiFg(`Adopted ${selected.path} as ${adopted.id}.`, theme.success)}`);
		});

	const actions = recordLifecycleActions(ctx, actionBar, runModal, reload, "document", () => {
		const selected = currentDoc();
		if (!selected || selected.recordSource || selected.kind === "file") return undefined;
		return selected;
	});

	const handleYank = async () => {
		const selected = currentDoc();
		if (selected) await copyRecordId(ctx.screen, actionBar, docSelector(selected));
	};

	docList.on("select item", syncReader);
	docList.key(["right", "l", "enter"], () => reader.focus());
	reader.key(["left", "h", "escape"], () => docList.focus());

	keys.bind(["v", "V"], () => {
		if (modalActive()) return;
		showArchived = !showArchived;
		void reload();
	});
	keys.bind(["/"], () => void handleSearch());
	keys.bind(["l", "L"], () => void handleLabels());
	keys.bind(["n", "N"], () => void handleCreate());
	keys.bind(["e", "E"], () => void handleEdit());
	keys.bind(["p", "P"], () => void handleAdopt());
	const { handleArchive, handleRestore, handleDelete } = actions;
	keys.bind(["a", "A"], () => void handleArchive());
	keys.bind(["r", "R"], () => void handleRestore());
	keys.bind(["x", "X"], () => void handleDelete());
	keys.bind(["y", "Y"], () => void handleYank());

	const store = await ctx.core.getContentStore();
	const unsubscribe = store.subscribe(
		(event) => {
			if (event.type === "decisions") return;
			const selected = currentDoc();
			if (selected) preferredSelector ??= docSelector(selected);
			void reload().catch((error) => actionBar.showNotice(error instanceof Error ? error.message : String(error)));
		},
		{ emitCurrent: false },
	);
	await reload();
	return mount(keys, modalActive, unsubscribe);
}
