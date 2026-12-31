import { useRef } from "react";
import { Button } from "../../../../shared/web/components/ui";
import { useI18n } from "../../../../shared/web/contexts/I18nContext";
import { useOnChange } from "../../../../shared/web/hooks/useOnChange.ts";

/** A task link can fail on any originating page, including the workspace Overview. */
export default function TaskRouteNotice({ message, onDismiss }: { message: string; onDismiss: () => void }) {
	const { t } = useI18n();
	const alert = useRef<HTMLDivElement>(null);
	useOnChange(message, () => {
		alert.current?.focus();
	});
	return (
		<div
			ref={alert}
			role="alert"
			tabIndex={-1}
			className="fixed left-1/2 top-4 z-[70] flex w-[min(32rem,calc(100%-2rem))] -translate-x-1/2 items-start justify-between gap-4 rounded-control border border-blocked bg-blocked-bg px-4 py-3 text-sm text-blocked shadow-lg focus-ring"
		>
			<span>{message}</span>
			<Button
				variant="quiet"
				size="sm"
				className="text-blocked hover:bg-blocked/10 hover:text-blocked"
				onClick={onDismiss}
			>
				{t("common.dismiss")}
			</Button>
		</div>
	);
}
