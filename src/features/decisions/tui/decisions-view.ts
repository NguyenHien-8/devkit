import blessed from "neo-neo-bblessed";
import { getAdditionalDecisionMarkdown } from "../../../infrastructure/markdown/structured-sections.ts";
import { createListModal, type InlineActionPill } from "../../../shared/tui/components/action-bar.ts";
import { openConfirmPopup } from "../../../shared/tui/components/confirm-popup.ts";
import { formatShellKeyHints } from "../../../shared/tui/footer-content.ts";
import { type DevKitTuiTheme, getTuiTheme, tuiFg } from "../../../shared/tui/theme.ts";
import {
	createScopedKeyBinder,
	type MountedTabController,
	type ShellTabContext,
} from "../../../shared/tui/views/view-types.ts";
import { formatUtcDateForDisplay } from "../../../shared/utc-date-display.ts";
import {
	archiveFilters,
	copyRecordId,
	lifecyclePills,
	recordIncludes,
	recordLifecycleActions,
	searchRecords,
} from "../../records/tui/record-actions.ts";
import { createRecordPanes } from "../../records/tui/record-panes.ts";
import { openSingleSelectFilterPopup } from "../../tasks/tui/filter-popup.ts";
import { buildDecisionLineage, resolveDecisionCapabilities } from "../domain/decision-lifecycle.ts";
import { getDecisionStatusValues } from "../domain/decision-status.ts";
import type { Decision } from "../types/decisions.ts";

function decisionMatchesSearch(decision: Decision, needle: string): boolean {
	return recordIncludes(needle, [
		decision.id,
		decision.title,
		decision.status,
		decision.context,
		decision.decision,
		decision.consequences,
		decision.alternatives ?? "",
		decision.rawContent ?? "",
	]);
}

function formatDecisionStatusBadge(decision: Decision, theme: DevKitTuiTheme): string {
	const lower = decision.status.trim().toLowerCase();
	const label = blessed.helpers.escape(decision.status);
	if (lower === "superseded" || decision.supersededBy) {
		return tuiFg(`↷ ${label}`, theme.muted);
	}
	if (lower === "accepted") {
		return tuiFg(`● ${label}`, theme.success);
	}
	if (lower === "rejected") {
		return tuiFg(`✕ ${label}`, theme.danger);
	}
	return tuiFg(`◐ ${label}`, theme.waiting);
}

function appendSection(lines: string[], heading: string, body?: string): void {
	const trimmed = body?.trim();
	if (!trimmed) return;
	lines.push(`## ${heading}`, "", trimmed, "");
}

function formatDecisionMarkdown(decision: Decision, allDecisions: readonly Decision[], dateFormat?: string): string {
	const lineage = buildDecisionLineage(decision, allDecisions);
	const meta = [
		`**${decision.id}**`,
		`Status: **${decision.status}**`,
		`Date: ${formatUtcDateForDisplay(decision.date, { dateFormat })}`,
	];
	if (decision.sourceQuestion) {
		meta.push(`Source Question: ${decision.sourceQuestion.taskId} #${decision.sourceQuestion.index}`);
	}
	if (lineage.supersedes.length > 0) {
		meta.push(`Supersedes: ${lineage.supersedes.map((item) => item.id).join(", ")}`);
	}
	if (lineage.supersededBy) {
		meta.push(`Superseded By: ${lineage.supersededBy.id}`);
	}
	if (decision.archived) {
		meta.push("State: Archived");
	}

	const sections: string[] = [];
	appendSection(sections, "Context", decision.context);
	appendSection(sections, "Decision", decision.decision);
	appendSection(sections, "Consequences", decision.consequences);
	appendSection(sections, "Alternatives", decision.alternatives);

	sections.push(getAdditionalDecisionMarkdown(decision.rawContent));
	const body = sections.join("\n").trim() || "*No decision details recorded yet.*";

	return `# ${decision.title}\n\n${meta.join(" · ")}\n\n---\n\n${body}`;
}

export async function mountDecisionsTab(
	ctx: ShellTabContext,
	options: { initialDecisionId?: string } = {},
): Promise<MountedTabController> {
	const theme = getTuiTheme();
	const keys = createScopedKeyBinder(ctx.screen, ctx.isOverlayOpen);

	let showArchived = false;
	let statusFilter = "";
	let searchQuery = "";
	let preferredId = options.initialDecisionId;

	const {
		leftPane,
		filterStrip,
		recordList: decisionList,
		actionStrip,
		reader,
		actionBar,
		beginLoad,
		mount,
	} = createRecordPanes(ctx, "decisions");
	const footerParts = [
		`${tuiFg("[Tab]", theme.accentText)}Next Tab`,
		`${tuiFg("[V]", theme.accentText)}Active/Arch`,
		`${tuiFg("[S]", theme.accentText)}Status`,
		`${tuiFg("[/]", theme.accentText)}Search`,
		`${tuiFg("[N]", theme.accentText)}New`,
		`${tuiFg("[E]", theme.accentText)}Edit`,
		`${tuiFg("[C/D]", theme.accentText)}Accept/Reject`,
		`${tuiFg("[A/R/X]", theme.accentText)}Lifecycle`,
		`${tuiFg("[Y]", theme.accentText)}Yank`,
		formatShellKeyHints(theme),
	];
	actionBar.setContent(` ${footerParts.join(" | ")}`);

	let allDecisions: Decision[] = [];
	let visibleDecisions: Decision[] = [];
	let configuredStatuses: string[] = ["proposed", "accepted", "rejected", "superseded"];
	let dateFormat: string | undefined;

	const currentDecision = (): Decision | undefined => visibleDecisions[decisionList.selected ?? 0];

	const syncReader = () => {
		filterStrip.update([
			...archiveFilters(showArchived, (value) => {
				showArchived = value;
				void reload();
			}),
			{
				id: "status",
				shortcut: "S",
				label: statusFilter || "Status",
				tone: statusFilter ? "waiting" : "accent",
				onPress: () => void handleStatusFilter(),
			},
			{
				id: "search",
				shortcut: "/",
				label: searchQuery || "Search",
				tone: searchQuery ? "waiting" : "accent",
				onPress: () => void handleSearch(),
			},
		]);

		const selected = currentDecision();
		if (!selected) {
			actionStrip.update([{ id: "new", shortcut: "N", label: "New Decision", onPress: () => void handleCreate() }]);
			reader.setMarkdown(
				"*No decisions match the current filter. Press **[N]** or click **[N]New Decision** to create one.*",
			);
			ctx.screen.render();
			return;
		}

		const caps = resolveDecisionCapabilities(selected, configuredStatuses);
		const pills: InlineActionPill[] = [{ id: "new", shortcut: "N", label: "New", onPress: () => void handleCreate() }];
		if (caps.canEdit) {
			pills.push({ id: "edit", shortcut: "E", label: "Edit", active: true, onPress: () => void handleEdit() });
		}
		if (caps.canAccept) {
			pills.push({ id: "accept", shortcut: "C", label: "Accept", tone: "success", onPress: () => void handleAccept() });
		}
		if (caps.canReject) {
			pills.push({ id: "reject", shortcut: "D", label: "Reject", tone: "danger", onPress: () => void handleReject() });
		}
		pills.push(...lifecyclePills(caps, actions, handleYank));
		actionStrip.update(pills);

		reader.setMarkdown(formatDecisionMarkdown(selected, allDecisions, dateFormat));
		reader.setScrollPerc?.(0);
		ctx.screen.render();
	};

	const reload = async () => {
		const isCurrent = beginLoad();
		const [activeList, archivedList, config] = await Promise.all([
			ctx.core.listDecisions(),
			ctx.core.listArchivedDecisions(),
			ctx.core.filesystem.loadConfig(),
		]);
		if (!isCurrent()) return;
		allDecisions = [...activeList, ...archivedList];
		configuredStatuses = getDecisionStatusValues(config ?? undefined);
		dateFormat = config?.dateFormat;

		const source = showArchived ? archivedList : activeList;
		const needle = searchQuery.trim().toLowerCase();
		const statusLower = statusFilter.trim().toLowerCase();
		visibleDecisions = source.filter((item) => {
			if (statusLower && item.status.trim().toLowerCase() !== statusLower) return false;
			if (needle && !decisionMatchesSearch(item, needle)) return false;
			return true;
		});

		leftPane.setLabel?.(` ${showArchived ? "Archived Decisions" : "Decisions"} (${visibleDecisions.length}) `);
		if (visibleDecisions.length === 0) {
			decisionList.setItems([` ${tuiFg("No matching decisions.", theme.muted)}`]);
		} else {
			decisionList.setItems(
				visibleDecisions.map((item) => {
					const id = blessed.helpers.escape(item.id);
					const title = blessed.helpers.escape(item.title);
					const badge = formatDecisionStatusBadge(item, theme);
					return ` ${tuiFg(id, theme.accentText)} · ${badge} · {bold}${title}{/bold}`;
				}),
			);
			const idx = preferredId
				? visibleDecisions.findIndex((item) => item.id.toLowerCase() === preferredId?.toLowerCase())
				: 0;
			preferredId = undefined;
			decisionList.select(Math.max(0, idx));
		}
		syncReader();
	};

	const { run: runModal, isActive: modalActive } = createListModal(actionBar, theme.danger, decisionList, ctx.screen);

	const handleStatusFilter = () =>
		runModal(async () => {
			const choices = [
				{ label: "All Statuses", value: "" },
				...configuredStatuses.map((s) => ({ label: s, value: s })),
			];
			const chosen = await openSingleSelectFilterPopup({
				screen: ctx.screen,
				title: "Filter Decisions by Status",
				choices,
				selectedValue: statusFilter,
			});
			if (chosen === null) return;
			statusFilter = chosen;
			await reload();
		});

	const handleSearch = () =>
		runModal(() =>
			searchRecords(
				ctx.screen,
				"Search Decisions",
				"Filter by ID, title, status, or ADR text (blank to clear):",
				searchQuery,
				async (next) => {
					searchQuery = next;
					await reload();
				},
			),
		);

	const handleCreate = () =>
		actions.handleCreate((id) => {
			showArchived = false;
			preferredId = id;
		});
	const handleEdit = () =>
		runModal(async () => {
			const selected = currentDecision();
			if (!selected || selected.recordSource || selected.archived) return;
			const filePath = ctx.core.filesystem.contentRecordFilePath("decision", selected);
			await actions.handleEdit(filePath, selected.id, () => {
				preferredId = selected.id;
			});
		});

	const changeDecision = (action: "accept" | "reject") =>
		runModal(async () => {
			const selected = currentDecision();
			if (!selected || selected.recordSource || selected.archived) return;
			const caps = resolveDecisionCapabilities(selected, configuredStatuses);
			const accept = action === "accept";
			if (accept ? !caps.canAccept : !caps.canReject) return;
			if (
				!accept &&
				!(await openConfirmPopup({
					screen: ctx.screen,
					title: "Reject Decision",
					message: `Mark "${selected.id} - ${selected.title}" as ${caps.rejectedStatus ?? "rejected"}?`,
				}))
			)
				return;
			const updated = accept ? await ctx.core.acceptDecision(selected.id) : await ctx.core.rejectDecision(selected.id);
			preferredId = updated.id;
			ctx.onDataChanged?.();
			await reload();
			const verb = accept ? "Accepted" : "Rejected";
			actionBar.showNotice(` ${tuiFg(`${verb} ${updated.id}.`, accept ? theme.success : theme.waiting)}`);
		});
	const handleAccept = () => changeDecision("accept");
	const handleReject = () => changeDecision("reject");

	const actions = recordLifecycleActions(ctx, actionBar, runModal, reload, "decision", () => {
		const selected = currentDecision();
		if (!selected || selected.recordSource) return undefined;
		return selected;
	});

	const handleYank = async () => {
		const selected = currentDecision();
		if (selected) await copyRecordId(ctx.screen, actionBar, selected.id);
	};

	decisionList.on("select item", syncReader);
	decisionList.key(["right", "l", "enter"], () => reader.focus());
	reader.key(["left", "h", "escape"], () => decisionList.focus());

	keys.bind(["v", "V"], () => {
		if (modalActive()) return;
		showArchived = !showArchived;
		void reload();
	});
	keys.bind(["s", "S"], () => void handleStatusFilter());
	keys.bind(["/"], () => void handleSearch());
	keys.bind(["n", "N"], () => void handleCreate());
	keys.bind(["e", "E"], () => void handleEdit());
	keys.bind(["c", "C"], () => void handleAccept());
	keys.bind(["d", "D"], () => void handleReject());
	const { handleArchive, handleRestore, handleDelete } = actions;
	keys.bind(["a", "A"], () => void handleArchive());
	keys.bind(["r", "R"], () => void handleRestore());
	keys.bind(["x", "X"], () => void handleDelete());
	keys.bind(["y", "Y"], () => void handleYank());

	const store = await ctx.core.getContentStore();
	const unsubscribe = store.subscribe(
		(event) => {
			if (event.type === "documents") return;
			preferredId ??= currentDecision()?.id;
			void reload().catch((error) => actionBar.showNotice(error instanceof Error ? error.message : String(error)));
		},
		{ emitCurrent: false },
	);
	await reload();
	return mount(keys, modalActive, unsubscribe);
}
