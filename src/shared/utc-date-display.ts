import { parseStoredUtcDate } from "./utc-timestamp.ts";

export type UtcDateDisplayOptions = {
	appendUtcLabel?: boolean;
	/**
	 * Optional display-only format such as "dd/mm/yyyy" or "mm/dd/yyyy hh:mm".
	 * Rearranges the canonical UTC value for display; storage stays canonical.
	 * Invalid formats fall back to the canonical `yyyy-mm-dd[ hh:mm]` output.
	 */
	dateFormat?: string;
};

const utcLabelPattern = /\s+\(UTC\)$/i;
const canonicalDisplayPattern = /^(\d{4})-(\d{2})-(\d{2})(?: (\d{2}):(\d{2}))?$/;

function countToken(value: string, token: string): number {
	return value.split(token).length - 1;
}

/**
 * Rearranges a canonical `yyyy-mm-dd[ hh:mm]` value using a custom display format.
 * The format is split at the first whitespace into a date part and an optional time part.
 * Date part tokens (case-insensitive, each exactly once): yyyy, mm (month), dd; other characters are literal.
 * Time part tokens: hh, mm (minutes). Returns null when the format is invalid.
 */
function applyDateFormat(dateFormat: string, canonicalMatch: RegExpMatchArray): string | null {
	const [, year, month, day, hours, minutes] = canonicalMatch;
	if (!year || !month || !day) return null;

	const trimmedFormat = dateFormat.trim();
	if (!trimmedFormat) return null;

	const whitespaceIndex = trimmedFormat.search(/\s/);
	const datePart = whitespaceIndex === -1 ? trimmedFormat : trimmedFormat.slice(0, whitespaceIndex);
	const timePart = whitespaceIndex === -1 ? "" : trimmedFormat.slice(whitespaceIndex).trim();

	const lowerDatePart = datePart.toLowerCase();
	const hasValidDateTokens =
		countToken(lowerDatePart, "yyyy") === 1 &&
		countToken(lowerDatePart, "mm") === 1 &&
		countToken(lowerDatePart, "dd") === 1;
	if (!hasValidDateTokens) return null;

	if (timePart) {
		const lowerTimePart = timePart.toLowerCase();
		if (countToken(lowerTimePart, "hh") !== 1 || countToken(lowerTimePart, "mm") !== 1) return null;
	}

	// Single-pass replacement: substituted digits are never re-matched.
	const formattedDate = datePart.replace(/yyyy|mm|dd/gi, (token) => {
		const lowerToken = token.toLowerCase();
		if (lowerToken === "yyyy") return year;
		return lowerToken === "mm" ? month : day;
	});

	// Date-only stored values render the date part only; never invent a midnight time.
	if (!hours || !minutes) return formattedDate;

	// Stored values with a time always render it: via the format's time part when
	// present, otherwise by appending the canonical time.
	if (!timePart) return `${formattedDate} ${hours}:${minutes}`;

	const formattedTime = timePart.replace(/hh|mm/gi, (token) => (token.toLowerCase() === "hh" ? hours : minutes));
	return `${formattedDate} ${formattedTime}`;
}

export function formatUtcDateForDisplay(dateStr: string | undefined, options: UtcDateDisplayOptions = {}): string {
	const value = (dateStr ?? "").trim().replace(utcLabelPattern, "").trim();
	if (!value) return "";

	let displayValue = value.includes("T") && parseStoredUtcDate(value) ? value.slice(0, 16).replace("T", " ") : value;
	if (options.dateFormat) {
		const canonicalMatch = displayValue.match(canonicalDisplayPattern);
		if (canonicalMatch) {
			displayValue = applyDateFormat(options.dateFormat, canonicalMatch) ?? displayValue;
		}
	}
	return options.appendUtcLabel ? `${displayValue} (UTC)` : displayValue;
}

/**
 * How plain CLI output, such as `task view --plain` and `decision view --plain`, shows a stored date:
 * canonical UTC with the label. docs/guides/ADVANCED-CONFIG.md keeps plain output independent of `dateFormat`.
 */
export function formatUtcDateForPlainText(dateStr: string): string {
	return formatUtcDateForDisplay(dateStr, { appendUtcLabel: true });
}
