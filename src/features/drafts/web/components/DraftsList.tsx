import { useCallback, useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { APP_PAGES, localizedAppPage } from "../../../../app/web/lib/app-pages";
import { NewButton, PageHeader } from "../../../../shared/web/components/PageHeader";
import { useBrowserAccess } from "../../../../shared/web/contexts/BrowserAccessContext";
import { useI18n } from "../../../../shared/web/contexts/I18nContext";
import { readMovedFailureState } from "../../../../shared/web/lib/api";
import PriorityBars from "../../../overview/web/components/PriorityBars";
import { RecordFilterTabs } from "../../../records/web/components/RecordPage";
import { getTaskCapabilities, type TaskCapabilities } from "../../../tasks/domain/task-lifecycle";
import { sortTasks } from "../../../tasks/domain/task-sorting.ts";
import type { Task } from "../../../tasks/types/tasks.ts";
import StatusMark from "../../../tasks/web/components/StatusMark";
import TaskLastChange from "../../../tasks/web/components/TaskLastChange";
import TaskLink, { isTaskOpeningClick, useOpenTask } from "../../../tasks/web/components/TaskLink";
import { ROW_LAYOUTS, ROW_PADDING } from "../../../tasks/web/components/TaskList";
import { SECONDARY_BUTTON } from "../../../tasks/web/components/TaskPageLayout";
import TaskTags from "../../../tasks/web/components/TaskTags";
import type { ReportDependencyCleanup } from "../../../tasks/web/hooks/useDependencyCleanupNotice";
import { saveWithCompletionPrompt } from "../../../tasks/web/lib/completion-prompt";
import { taskLinkLabel } from "../../../tasks/web/lib/task-links.ts";

interface DraftsListProps {
	/** Opens the dialog that creates a draft. */
	onNewDraft: () => void;
	/** The configured statuses in workflow order. */
	statuses: string[];
	/** The configured priorities, highest first. */
	priorities?: string[];
	dateFormat?: string;
	/** Reports the records that lost a link to a deleted draft, and those that keep one. */
	onDependencyCleanup: ReportDependencyCleanup;
}

/**
 * The Drafts page: active and archived drafts in the look of Tasks list rows, in the order `devkit draft list` prints
 * them (priority, then ID). Active drafts offer Promote to task; archived drafts offer Restore and Delete.
 */
export default function DraftsList({
	onNewDraft,
	statuses,
	priorities,
	dateFormat,
	onDependencyCleanup,
}: DraftsListProps) {
	const { apiClient, canWrite } = useBrowserAccess();
	const { t } = useI18n();
	const openDraft = useOpenTask();
	const [params, setParams] = useSearchParams();
	const stateFilter = params.get("archived") === "true" ? "archived" : "active";
	// Null until the first read lands. A later read replaces the rows when it lands, so they stay on screen meanwhile.
	const [drafts, setDrafts] = useState<Task[] | null>(null);
	// A failed read replaces the rows with its message and Retry; a failed mutation keeps them and shows its message
	// above them.
	const [readError, setReadError] = useState<string | null>(null);
	const [mutationError, setMutationError] = useState<string | null>(null);
	// Each read takes the next number, and only the newest read may change the page.
	const newestRead = useRef(0);
	const mutationInFlight = useRef(false);
	const [isMutating, setIsMutating] = useState(false);
	const newDraftButton = useRef<HTMLButtonElement>(null);
	const primaryButtons = useRef(new Map<string, HTMLButtonElement>());

	const loadDrafts = useCallback(async () => {
		const read = ++newestRead.current;
		try {
			const result = await apiClient.fetchDrafts(stateFilter === "archived" ? { archived: true } : undefined);
			if (read !== newestRead.current) return;
			setDrafts(result);
			setReadError(null);
		} catch (error) {
			if (read !== newestRead.current) return;
			setReadError(error instanceof Error ? error.message : t("drafts.failedToLoad"));
		}
	}, [apiClient, stateFilter, t]);

	useEffect(() => {
		void loadDrafts();
		const reload = () => void loadDrafts();
		window.addEventListener("drafts-updated", reload);
		return () => window.removeEventListener("drafts-updated", reload);
	}, [loadDrafts]);

	const orderedDrafts = drafts === null ? [] : sortTasks(drafts, "priority", priorities);

	const focusNeighborAfterRemoval = (draftId: string) => {
		const index = orderedDrafts.findIndex((item) => item.id === draftId);
		const neighbor = orderedDrafts[index + 1] ?? orderedDrafts[index - 1];
		(neighbor ? primaryButtons.current.get(neighbor.id) : newDraftButton.current)?.focus();
	};

	const promoteDraft = async (draft: Task) => {
		if (mutationInFlight.current) return;
		mutationInFlight.current = true;
		setIsMutating(true);
		setMutationError(null);
		try {
			const result = await saveWithCompletionPrompt(t("taskDetails.confirmIncomplete"), (force) =>
				apiClient.promoteDraft(draft.id, force),
			);
			if (!result) return;
			onDependencyCleanup(draft.id, result);
			await loadDrafts();
			focusNeighborAfterRemoval(draft.id);
		} catch (error) {
			setMutationError(error instanceof Error ? error.message : t("drafts.failedToPromote"));
		} finally {
			mutationInFlight.current = false;
			setIsMutating(false);
		}
	};

	const changeArchivedDraft = async (draft: Task, action: "restore" | "delete") => {
		const restore = action === "restore";
		if (mutationInFlight.current) return;
		if (
			!window.confirm(
				t(restore ? "recordArchive.confirmRestore" : "recordArchive.confirmDelete", { title: draft.title }),
			)
		)
			return;
		mutationInFlight.current = true;
		setIsMutating(true);
		setMutationError(null);
		try {
			try {
				if (restore) await apiClient.restoreDraft(draft.id);
				else onDependencyCleanup(draft.id, await apiClient.deleteDraft(draft.id));
			} catch (error) {
				if (!readMovedFailureState(error, restore ? "restoreState" : "deleteState")) {
					setMutationError(error instanceof Error ? error.message : String(error));
					return;
				}
				try {
					window.alert(t(restore ? "recordArchive.commitFailedRestoreTask" : "recordArchive.commitFailedDeleteTask"));
				} catch {
					// Ignore blocked dialog after the disk change succeeded.
				}
			}
			await loadDrafts();
			focusNeighborAfterRemoval(draft.id);
		} finally {
			mutationInFlight.current = false;
			setIsMutating(false);
		}
	};

	const rememberPrimaryButton = (id: string) => (button: HTMLButtonElement | null) => {
		if (button) primaryButtons.current.set(id, button);
		else primaryButtons.current.delete(id);
	};

	const idWidth = `${Math.max(0, ...orderedDrafts.map((draft) => draft.id.length))}ch`;

	const handleChangeStateFilter = (nextValue: string) => {
		const nextState = nextValue === "archived" ? "archived" : "active";
		if (nextState === stateFilter) return;
		setDrafts(null);
		setReadError(null);
		setMutationError(null);
		const next = new URLSearchParams(params);
		if (nextState === "archived") next.set("archived", "true");
		else next.delete("archived");
		setParams(next, { replace: true });
	};

	return (
		<>
			<PageHeader
				title={localizedAppPage(APP_PAGES.drafts, t).label}
				count={drafts === null || readError ? undefined : drafts.length}
			>
				<div className="flex flex-wrap items-center justify-between gap-2">
					{canWrite ? (
						<RecordFilterTabs
							label={t("recordArchive.stateFilter")}
							options={[
								{ value: "active", label: t("common.active") },
								{ value: "archived", label: t("common.archived") },
							]}
							value={stateFilter}
							onChange={handleChangeStateFilter}
						/>
					) : (
						<span />
					)}
					{canWrite && <NewButton ref={newDraftButton} label={t("drafts.newDraft")} onClick={onNewDraft} />}
				</div>
			</PageHeader>
			{readError ? (
				<div role="alert" className="panel-gutter py-10 text-center text-sm">
					<p className="text-blocked">{readError}</p>
					<button type="button" onClick={() => void loadDrafts()} className={`${SECONDARY_BUTTON} mt-3`}>
						{t("common.retry")}
					</button>
				</div>
			) : drafts === null ? (
				<p role="status" className="panel-gutter py-10 text-center text-sm text-ink-2">
					{t("drafts.loadingDrafts")}
				</p>
			) : (
				<>
					{mutationError && (
						<p role="alert" className="border-b border-line-soft panel-gutter py-2.5 text-sm text-blocked">
							{mutationError}
						</p>
					)}
					{orderedDrafts.length === 0 ? (
						<p className="panel-gutter py-10 text-center text-sm text-ink-2">
							{stateFilter === "archived" ? t("drafts.noArchivedDrafts") : t("drafts.emptyList")}
						</p>
					) : (
						<ul className="relative @container">
							{orderedDrafts.map((draft) => (
								<DraftRow
									key={draft.id}
									draft={draft}
									capabilities={getTaskCapabilities(draft, { readOnly: !canWrite, isDraft: true })}
									statuses={statuses}
									priorities={priorities}
									idWidth={idWidth}
									dateFormat={dateFormat}
									isMutating={isMutating}
									primaryButtonRef={rememberPrimaryButton(draft.id)}
									onOpen={openDraft}
									onPromote={promoteDraft}
									onRestore={(draft) => changeArchivedDraft(draft, "restore")}
									onDelete={(draft) => changeArchivedDraft(draft, "delete")}
								/>
							))}
						</ul>
					)}
				</>
			)}
		</>
	);
}

interface DraftRowProps {
	draft: Task;
	capabilities: TaskCapabilities;
	statuses: string[];
	priorities?: string[];
	idWidth: string;
	dateFormat?: string;
	isMutating: boolean;
	primaryButtonRef: (button: HTMLButtonElement | null) => void;
	onOpen: (draft: Task) => void;
	onPromote: (draft: Task) => void;
	onRestore: (draft: Task) => void;
	onDelete: (draft: Task) => void;
}

const ROW_ACTION_BUTTON =
	"inline-flex h-5 shrink-0 items-center whitespace-nowrap rounded-[6px] px-1.5 text-xs font-medium text-ink-2 transition-colors duration-200 hover:bg-line hover:text-ink focus-ring aria-disabled:opacity-50";

function DraftRow({
	draft,
	capabilities,
	statuses,
	priorities,
	idWidth,
	dateFormat,
	isMutating,
	primaryButtonRef,
	onOpen,
	onPromote,
	onRestore,
	onDelete,
}: DraftRowProps) {
	return (
		<li className="border-t border-line-soft first:border-t-0">
			<div
				role="none"
				onClick={(event) => {
					if (isTaskOpeningClick(event)) onOpen(draft);
				}}
				className={`grid cursor-pointer items-start gap-x-2.5 gap-y-1 panel-gutter transition-colors duration-200 hover:bg-hover ${ROW_PADDING} ${ROW_LAYOUTS.topLevel.grid}`}
			>
				<span className="flex h-5 items-center">
					<PriorityBars priority={draft.priority} priorities={priorities} />
				</span>
				<span className="font-mono text-xs leading-5 font-medium text-ink-3" style={{ width: idWidth }}>
					{draft.id}
				</span>
				<span className="flex h-5 items-center">
					<StatusMark status={draft.status} statuses={statuses} />
				</span>
				<DraftRowTitle draft={draft} />
				<DraftRowDetails
					draft={draft}
					capabilities={capabilities}
					dateFormat={dateFormat}
					isMutating={isMutating}
					primaryButtonRef={primaryButtonRef}
					onPromote={onPromote}
					onRestore={onRestore}
					onDelete={onDelete}
				/>
			</div>
		</li>
	);
}

function DraftRowTitle({ draft }: { draft: Task }) {
	const { t } = useI18n();
	return (
		<div className="flex min-w-0">
			<TaskLink
				task={draft}
				title={draft.title}
				aria-label={taskLinkLabel(draft, t)}
				className="min-w-0 max-w-fit rounded-[4px] text-left text-sm font-medium text-ink wrap-anywhere focus-ring lg:text-[0.8125rem]/5 @5xl:truncate"
			>
				{draft.title}
			</TaskLink>
		</div>
	);
}

function DraftRowDetails({
	draft,
	capabilities,
	dateFormat,
	isMutating,
	primaryButtonRef,
	onPromote,
	onRestore,
	onDelete,
}: Pick<
	DraftRowProps,
	"draft" | "capabilities" | "dateFormat" | "isMutating" | "primaryButtonRef" | "onPromote" | "onRestore" | "onDelete"
>) {
	const { t } = useI18n();
	const [firstAssignee, ...otherAssignees] = draft.assignee;
	return (
		<div
			className={`flex flex-wrap items-center gap-x-3 gap-y-1 @5xl:min-h-5 @5xl:flex-nowrap @5xl:justify-end ${ROW_LAYOUTS.topLevel.details}`}
		>
			<div className="flex min-w-0 flex-wrap items-center gap-1.5 empty:hidden @5xl:flex-nowrap @5xl:justify-end">
				<TaskTags task={draft} />
			</div>
			<span
				className="min-w-0 truncate font-mono text-xs text-ink-2 empty:hidden @5xl:w-[6.5rem] @5xl:empty:block"
				title={draft.assignee.join(", ")}
			>
				{firstAssignee}
				{otherAssignees.length > 0 && <span className="text-ink-3"> +{otherAssignees.length}</span>}
			</span>
			<span className="whitespace-nowrap text-xs text-ink-3 @5xl:w-20 @5xl:text-right">
				<TaskLastChange task={draft} dateFormat={dateFormat} />
			</span>
			<div className="ml-auto flex shrink-0 items-center gap-1">
				{capabilities.canPromote && (
					<button
						ref={primaryButtonRef}
						type="button"
						aria-disabled={isMutating || undefined}
						onClick={(event) => {
							event.stopPropagation();
							onPromote(draft);
						}}
						className={ROW_ACTION_BUTTON}
					>
						{t("drafts.promote")}
						<span className="sr-only"> {draft.id}</span>
					</button>
				)}
				{capabilities.canRestore && (
					<button
						ref={primaryButtonRef}
						type="button"
						aria-disabled={isMutating || undefined}
						onClick={(event) => {
							event.stopPropagation();
							onRestore(draft);
						}}
						className={ROW_ACTION_BUTTON}
					>
						{t("common.restore")}
						<span className="sr-only"> {draft.id}</span>
					</button>
				)}
				{capabilities.canDelete && (
					<button
						type="button"
						aria-disabled={isMutating || undefined}
						onClick={(event) => {
							event.stopPropagation();
							onDelete(draft);
						}}
						className={`${ROW_ACTION_BUTTON} text-blocked hover:text-blocked`}
					>
						{t("common.delete")}
						<span className="sr-only"> {draft.id}</span>
					</button>
				)}
			</div>
		</div>
	);
}
