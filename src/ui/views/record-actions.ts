import { copyToClipboard } from "../../utils/clipboard.ts";
import { decisionNotFoundMessage } from "../../utils/decision-id.ts";
import { documentNotFoundMessage } from "../../utils/document-id.ts";
import type { ActionBar, createListModal, InlineActionPill } from "../components/action-bar.ts";
import { openConfirmPopup } from "../components/confirm-popup.ts";
import { openTextPromptPopup } from "../components/text-prompt-popup.ts";
import { formatDeletionNotice } from "../task-lifecycle.ts";
import { getTuiTheme, tuiFg } from "../theme.ts";
import type { ShellTabContext } from "./view-types.ts";

export async function copyRecordId(screen: ShellTabContext["screen"], actionBar: ActionBar, id: string) {
	const copied = await copyToClipboard(id, screen);
	const theme = getTuiTheme();
	actionBar.showNotice(
		copied
			? ` ${tuiFg(`Copied ${id} to clipboard`, theme.success)}`
			: ` ${tuiFg("Failed to copy to clipboard", theme.danger)}`,
	);
}

export function archiveFilters(archived: boolean, select: (archived: boolean) => void): InlineActionPill[] {
	return [
		{ id: "active", label: "Active", active: !archived, onPress: () => select(false) },
		{ id: "archived", label: "Archived", active: archived, onPress: () => select(true) },
	];
}

export async function searchRecords(
	screen: ShellTabContext["screen"],
	title: string,
	label: string,
	initialValue: string,
	apply: (value: string) => Promise<void>,
) {
	const next = await openTextPromptPopup({
		screen,
		title,
		label,
		initialValue,
		allowEmpty: true,
		confirmLabel: "Apply",
	});
	if (next !== null) await apply(next);
}

export function recordLifecycleActions(
	ctx: ShellTabContext,
	actionBar: ActionBar,
	runModal: ReturnType<typeof createListModal>["run"],
	reload: () => Promise<void>,
	kind: "document" | "decision",
	selectedRecord: () => { id: string; title: string; archived?: boolean } | undefined,
) {
	const title = kind === "document" ? "Document" : "Decision";
	const notFound = kind === "document" ? documentNotFoundMessage : decisionNotFoundMessage;
	const theme = getTuiTheme();
	async function refresh() {
		ctx.onDataChanged?.();
		await reload();
	}
	return {
		handleArchive: () =>
			runModal(async () => {
				const selected = selectedRecord();
				if (!selected || selected.archived) return;
				const ok = await openConfirmPopup({
					screen: ctx.screen,
					title: `Archive ${title}`,
					message: `Archive "${selected.id} - ${selected.title}"?`,
				});
				if (!ok) return;
				await ctx.core.archiveContentRecord(kind, selected.id);
				await refresh();
				actionBar.showNotice(` ${tuiFg(`Archived ${selected.id}.`, theme.success)}`);
			}),
		handleRestore: () =>
			runModal(async () => {
				const selected = selectedRecord();
				if (!selected?.archived) return;
				await ctx.core.restoreContentRecord(kind, selected.id);
				await refresh();
				actionBar.showNotice(` ${tuiFg(`Restored ${selected.id}.`, theme.success)}`);
			}),
		handleDelete: () =>
			runModal(async () => {
				const selected = selectedRecord();
				if (!selected?.archived) return;
				const ok = await openConfirmPopup({
					screen: ctx.screen,
					title: `Delete Archived ${title}`,
					message: `Permanently delete "${selected.id}"?`,
				});
				if (!ok) return;
				const deletion = await ctx.core.deleteContentRecord(kind, selected.id);
				await refresh();
				actionBar.showNotice(
					deletion
						? ` ${tuiFg(formatDeletionNotice(deletion.id, deletion), theme.success)}`
						: ` ${tuiFg(notFound(selected.id), theme.danger)}`,
				);
			}),
	};
}

export function destroyRecordView(...widgets: { destroy(): void }[]) {
	for (const widget of widgets) widget.destroy();
}
