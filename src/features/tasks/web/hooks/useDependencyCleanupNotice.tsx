import { useEffect, useState } from "react";
import { SuccessToast } from "../../../../shared/web/components/SuccessToast";
import { formatVacatedIdCleanupMessage, type VacatedIdCleanupReport } from "../../domain/task-links";

export type ReportDependencyCleanup = (taskId: string, report: VacatedIdCleanupReport) => void;

/** The originating page keeps the result visible after the demoted task closes. */
export function useDependencyCleanupNotice() {
	const [notice, setNotice] = useState<{ message: string } | null>(null);
	useEffect(() => {
		if (!notice) return;
		const timer = setTimeout(() => setNotice(null), 4000);
		return () => clearTimeout(timer);
	}, [notice]);

	const onDependencyCleanup: ReportDependencyCleanup = (taskId, report) => {
		const message = formatVacatedIdCleanupMessage(taskId, report);
		if (message) setNotice({ message });
	};
	return {
		onDependencyCleanup,
		toast: notice && <SuccessToast message={notice.message} onDismiss={() => setNotice(null)} />,
	};
}
