export type Hunk = { old: number; removed: number; start: number; count: number };
export type Change = { from: string; path: string; type: string; hunks: Hunk[]; binary: boolean; ambiguous: boolean };
export type Diff = { base: string; candidate: string; changes: Map<string, Change> };
// Map an unchanged candidate span to the old start. A zero-length hunk
// shifts subsequent coordinates without marking the next line as modified.
export function originalLine(change: Change | undefined, line: number, end = line) {
	if (!change) return line;
	if (change.type === "A") return null;
	let low = 0;
	let high = change.hunks.length;
	while (low < high) {
		const mid = (low + high) >>> 1;
		if ((change.hunks[mid]?.start ?? Number.POSITIVE_INFINITY) <= end) low = mid + 1;
		else high = mid;
	}
	const h = change.hunks[low - 1];
	if (!h) return line;
	return line < h.start + h.count ? null : line - h.start - h.count + h.old + h.removed;
}

export function removed(change: Change | undefined, line: number, end = line) {
	if (!change) return false;
	if (change.type === "D") return true;
	let low = 0;
	let high = change.hunks.length;
	while (low < high) {
		const mid = (low + high) >>> 1;
		if ((change.hunks[mid]?.old ?? Number.POSITIVE_INFINITY) <= end) low = mid + 1;
		else high = mid;
	}
	const h = change.hunks[low - 1];
	return !!h && line < h.old + h.removed;
}
