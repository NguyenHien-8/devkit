import { copyToClipboard } from "../../../infrastructure/system/clipboard.ts";
import type { ActionBar, createListModal, InlineActionPill } from "../../../shared/tui/components/action-bar.ts";
import { openConfirmPopup } from "../../../shared/tui/components/confirm-popup.ts";
import { openTextPromptPopup } from "../../../shared/tui/components/text-prompt-popup.ts";
import { getTuiTheme, tuiFg } from "../../../shared/tui/theme.ts";
import type { ShellTabContext } from "../../../shared/tui/views/view-types.ts";
import { decisionNotFoundMessage } from "../../decisions/domain/decision-id.ts";
import { documentNotFoundMessage } from "../../documents/domain/document-id.ts";
import { formatDeletionNotice } from "../../tasks/tui/task-lifecycle.ts";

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
		handleEdit: async (filePath: string, id: string, select: () => void) => {
			const ok = await ctx.core.openEditor(filePath, ctx.screen);
			select();
			if (kind === "decision") ctx.onDataChanged?.();
			await reload();
			actionBar.showNotice(
				ok ? ` ${tuiFg(`Saved ${id}.`, theme.success)}` : ` ${tuiFg("Editor exited with an error.", theme.danger)}`,
			);
		},
		handleCreate: (select: (id: string) => void) =>
			runModal(async () => {
				const name = await openTextPromptPopup({
					screen: ctx.screen,
					title: `Create ${title}`,
					label: `${title} title:`,
					placeholder: kind === "document" ? "Architecture Guide" : "Use rounded borders in TUI",
					confirmLabel: "Create",
				});
				if (!name) return;
				const created =
					kind === "document"
						? await ctx.core.createDocumentFromInput({ title: name, content: `# ${name}\n\n` })
						: await ctx.core.createDecisionFromInput({ title: name });
				select(created.id);
				await refresh();
				actionBar.showNotice(` ${tuiFg(`Created ${created.id}. Press [E] to edit in your editor.`, theme.success)}`);
			}),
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

export function lifecyclePills(
	caps: { canArchive: boolean; canRestore: boolean; canDelete: boolean },
	actions: ReturnType<typeof recordLifecycleActions>,
	handleYank: () => unknown,
): InlineActionPill[] {
	const { handleArchive, handleRestore, handleDelete } = actions;
	const pills: InlineActionPill[] = [];
	if (caps.canArchive) {
		pills.push({
			id: "archive",
			shortcut: "A",
			label: "Archive",
			tone: "waiting",
			onPress: () => void handleArchive(),
		});
	}
	if (caps.canRestore) {
		pills.push({
			id: "restore",
			shortcut: "R",
			label: "Restore",
			tone: "success",
			onPress: () => void handleRestore(),
		});
	}
	if (caps.canDelete) {
		pills.push({ id: "delete", shortcut: "X", label: "Delete", tone: "danger", onPress: () => void handleDelete() });
	}
	pills.push({ id: "yank", shortcut: "Y", label: "Yank", onPress: () => void handleYank() });
	return pills;
}

export function recordIncludes(needle: string, fields: readonly (string | undefined)[]): boolean {
	return fields.join(" ").toLowerCase().includes(needle);
}
