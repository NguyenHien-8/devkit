import { useMemo } from "react";
import {
	DECISION_SECTION_KEYS,
	getAdditionalDecisionMarkdown,
} from "../../../../infrastructure/markdown/structured-sections";
import MermaidMarkdown from "../../../../shared/web/components/MermaidMarkdown";
import { useI18n } from "../../../../shared/web/contexts/I18nContext";
import { useTheme } from "../../../../shared/web/contexts/ThemeContext";
import { collectReadingSections } from "../../../../shared/web/utils/reading-markdown";
import type { Decision } from "../../types/decisions.ts";

/** Compile one Markdown document so links and reference definitions work across sections. */
export function useDecisionContent(record: Decision) {
	const { t } = useI18n();
	return useMemo(
		() =>
			collectReadingSections([
				...DECISION_SECTION_KEYS.map((key) => ({
					title: t(`decisions.section.${key}`),
					body: record[key]?.trim() || t("decisions.notRecorded"),
				})),
				{ body: getAdditionalDecisionMarkdown(record.rawContent) },
			]),
		[record, t],
	);
}

export function DecisionContent({ content }: { content: ReturnType<typeof useDecisionContent> }) {
	const { theme } = useTheme();
	return (
		<div className="record-markdown task-markdown min-w-0 wrap-anywhere" data-color-mode={theme} data-record-prose>
			<MermaidMarkdown source={content.source} sectionHeadings={content.headings} theme={theme} />
		</div>
	);
}
