import { useI18n } from "../../../../shared/web/contexts/I18nContext";
import { ArchiveBoxIcon, IconButton } from "../../../../shared/web/components/ui";

interface CleanupButtonProps {
	onClick: () => void;
}

/** The button on the final status of the list and the board that opens the cleanup dialog. */
export default function CleanupButton({ onClick }: CleanupButtonProps) {
	const { t } = useI18n();
	return (
		<IconButton label={t("cleanup.buttonLabel")} size="sm" onClick={onClick}>
			<ArchiveBoxIcon />
		</IconButton>
	);
}
