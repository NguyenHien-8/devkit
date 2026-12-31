import { useEffect, useMemo, useState } from "react";
import { useLocation, useOutletContext, useSearchParams } from "react-router-dom";
import { parseStoredUtcDate } from "../../../../shared/utc-timestamp";
import StoredDate from "../../../../shared/web/components/StoredDate";
import { useBrowserAccess } from "../../../../shared/web/contexts/BrowserAccessContext";
import { useI18n } from "../../../../shared/web/contexts/I18nContext";
import type { DecisionWithDetail } from "../../../../shared/web/lib/api";
import { createRecordUrlPath } from "../../../../shared/web/utils/urlHelpers";
import { RecordFilterTabs, RecordIndexHeader } from "../../../records/web/components/RecordPage";
import {
	indexLinkTarget,
	RecordIndexLink,
	RecordProjectFilter,
	RecordProjects,
	useRecordProjects,
} from "../../../records/web/components/RecordProjects";
import {
	DecisionStatusBadge,
	DecisionStatusMark,
	decisionStatusLabel,
	isStandardDecisionStatus,
	ReplacementDecisionLink,
} from "./DecisionStatus";

interface DecisionLogProps {
	decisions: readonly DecisionWithDetail[];
	archivedDecisions?: readonly DecisionWithDetail[];
	statuses: readonly string[];
	dateFormat?: string;
}

const columns =
	"grid grid-cols-[12px_minmax(0,1fr)_auto] items-center gap-x-3.5 px-4 sm:grid-cols-[12px_96px_minmax(0,1fr)_96px] sm:px-5 min-[73.8125rem]:grid-cols-[12px_96px_minmax(0,1fr)_250px_96px]";

export default function DecisionLog({ decisions, archivedDecisions, statuses, dateFormat }: DecisionLogProps) {
	const { apiClient, canWrite, workspaceRecords } = useBrowserAccess();
	const { t } = useI18n();
	const load = useOutletContext<{ isLoading?: boolean; error?: Error | null } | null>();
	const location = useLocation();
	const [params, setParams] = useSearchParams();
	const status = params.get("status") ?? "";
	const search = params.get("q") ?? "";
	const showingArchived = canWrite && params.get("archived") === "true";
	const [fetchedArchived, setFetchedArchived] = useState<DecisionWithDetail[]>([]);
	const [archivedLoading, setArchivedLoading] = useState(false);
	const [archivedError, setArchivedError] = useState<Error | null>(null);

	useEffect(() => {
		if (!showingArchived || archivedDecisions !== undefined) return;
		let current = true;
		setArchivedLoading(true);
		setArchivedError(null);
		apiClient
			.fetchDecisions({ archived: true })
			.then((items) => {
				if (!current) return;
				setFetchedArchived(items);
				setArchivedLoading(false);
			})
			.catch((cause) => {
				if (!current) return;
				setArchivedError(cause instanceof Error ? cause : new Error(String(cause)));
				setArchivedLoading(false);
			});
		return () => {
			current = false;
		};
	}, [apiClient, archivedDecisions, showingArchived]);

	const sourceDecisions = showingArchived ? (archivedDecisions ?? fetchedArchived) : decisions;
	const effectiveError = showingArchived && archivedDecisions === undefined ? archivedError : load?.error;
	const effectiveLoading = showingArchived && archivedDecisions === undefined ? archivedLoading : load?.isLoading;

	const { projects, projectFilter } = useRecordProjects(decisions, archivedDecisions, params.get("project"));
	const ordered = useMemo(
		() =>
			[...sourceDecisions].sort((a, b) => {
				const aTime = parseStoredUtcDate(a.date)?.getTime() ?? Number.NEGATIVE_INFINITY;
				const bTime = parseStoredUtcDate(b.date)?.getTime() ?? Number.NEGATIVE_INFINITY;
				return bTime - aTime || b.id.localeCompare(a.id, undefined, { numeric: true });
			}),
		[sourceDecisions],
	);
	const query = search.trim().toLowerCase();
	const visible = ordered.filter(
		(item) =>
			(!status || item.status.toLowerCase() === status.toLowerCase()) &&
			(!projectFilter || item.projectScope?.id === projectFilter) &&
			(!query || item.id.toLowerCase().includes(query) || item.title.toLowerCase().includes(query)),
	);
	const title = t(workspaceRecords ? "nav.allDecisions" : "nav.decisions");

	function changeFilter(key: string, value: string) {
		setParams(
			(current) => {
				const next = new URLSearchParams(current);
				if (value) next.set(key, value);
				else next.delete(key);
				return next;
			},
			{ replace: true },
		);
	}

	const empty = effectiveError
		? t("decisions.unableToLoad")
		: effectiveLoading
			? t("decisions.loading")
			: sourceDecisions.length === 0
				? showingArchived
					? t("decisions.noArchivedDecisions")
					: t("decisions.noDecisions")
				: t("decisions.noDecisionsMatch");

	return (
		<section aria-label={t("decisions.logLabel")} className="text-ink">
			<RecordIndexHeader
				title={title}
				count={
					status || query || projectFilter
						? t("common.countOfTotal", { visible: visible.length, total: sourceDecisions.length })
						: sourceDecisions.length
				}
				filter={
					<div className="flex flex-wrap items-center gap-2">
						<RecordFilterTabs
							label={t("decisions.filterByStatus")}
							value={status}
							options={[
								{ value: "", label: t("common.all") },
								...statuses.map((value) => ({ value, label: decisionStatusLabel(value, t) })),
							]}
							onChange={(value) => changeFilter("status", value)}
						/>
						{canWrite && (
							<RecordFilterTabs
								label={t("recordArchive.stateFilter")}
								options={[
									{ value: "", label: t("common.active") },
									{ value: "true", label: t("common.archived") },
								]}
								value={showingArchived ? "true" : ""}
								onChange={(value) => changeFilter("archived", value)}
							/>
						)}
						<RecordProjectFilter
							projects={projects}
							value={projectFilter}
							onChange={(value) => changeFilter("project", value)}
						/>
					</div>
				}
				search={{ label: t("decisions.searchDecisions"), value: search, onChange: (value) => changeFilter("q", value) }}
				create={
					canWrite
						? { label: t("decisions.newDecision"), ...indexLinkTarget(projectFilter, "/decisions/new") }
						: undefined
				}
			/>
			{visible.length === 0 || effectiveError ? (
				<p role={effectiveError ? "alert" : "status"} className="panel-gutter py-6 text-sm text-ink-2">
					{empty}
				</p>
			) : (
				<table className="block w-full text-left" aria-label={title}>
					<thead className="block">
						<tr className={`${columns} h-8 border-b border-line-soft section-caption`}>
							<th className="text-left font-[inherit]" aria-label={t("decisions.decisionStatus")} />
							<th className="text-left font-[inherit] hidden sm:block">{t("docs.id")}</th>
							<th className="text-left font-[inherit]">{t("common.title")}</th>
							<th className="text-left font-[inherit] hidden min-[73.8125rem]:block">{t("common.status")}</th>
							<th className="text-left font-[inherit]">{t("common.date")}</th>
						</tr>
					</thead>
					<RecordProjects projects={projects} records={visible} table>
						{(records) =>
							records.map((item) => (
								<DecisionLogRow
									key={item.path ?? item.id}
									item={item}
									indexSearch={location.search}
									dateFormat={dateFormat}
								/>
							))
						}
					</RecordProjects>
				</table>
			)}
		</section>
	);
}

function DecisionLogRow({
	item,
	indexSearch,
	dateFormat,
}: {
	item: DecisionWithDetail;
	indexSearch: string;
	dateFormat?: string;
}) {
	const { t } = useI18n();
	const recordPath = createRecordUrlPath("/decisions", item);
	const linkClassName = `focus-ring wrap-anywhere after:absolute after:inset-0 hover:underline ${
		item.status.toLowerCase() === "superseded" ? "text-ink-3" : "font-medium"
	}`;
	const statusCellVisible = Boolean(item.supersededBy || !isStandardDecisionStatus(item.status));

	return (
		<tr
			className={`${columns} relative min-h-[42px] border-t border-line-soft py-1.5 text-[13px] hover:bg-hover focus-within:bg-hover`}
		>
			<td>
				<DecisionStatusMark status={item.status} />
			</td>
			<td className="hidden truncate font-mono text-xs text-ink-2 sm:block">{item.id}</td>
			<td className="flex min-w-0 flex-wrap items-center gap-2">
				<RecordIndexLink
					project={item.projectScope}
					path={recordPath}
					indexSearch={indexSearch}
					className={linkClassName}
				>
					{item.title}
				</RecordIndexLink>
				<span className="block basis-full font-mono text-xs text-ink-3 sm:hidden">{item.id}</span>
			</td>
			<td
				className={`col-start-2 row-start-2 flex-wrap items-center gap-1 sm:col-start-3 min-[73.8125rem]:col-start-4 min-[73.8125rem]:row-start-1 min-[73.8125rem]:flex ${statusCellVisible ? "flex" : "hidden"}`}
			>
				<DecisionStatusBadge status={item.status} />
				{item.supersededBy && (
					<span className="text-xs text-ink-3">
						{t("decisions.byPrefix")}
						<ReplacementDecisionLink project={item.projectScope} id={item.supersededBy} indexSearch={indexSearch} />
					</span>
				)}
			</td>
			<td className="col-start-3 row-start-1 text-xs text-ink-3 sm:col-start-4 min-[73.8125rem]:col-start-5">
				<StoredDate value={item.date} dateFormat={dateFormat} compact />
			</td>
		</tr>
	);
}
