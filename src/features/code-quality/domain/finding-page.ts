import type { Finding } from "./comparison.ts";
import type { Diff } from "./correspondence.ts";
export type FileSelection = {
	search?: string;
	sort?: string;
	direction?: string;
	path?: string;
	offset: number;
	limit: number;
	findingOffset: number;
};
type Row = { path: string; count: number; lost: number; kinds: Set<Finding["kind"]> };

// Index the full comparison, retaining line objects only for one requested detail page.
export function findingPage(q: FileSelection, diff?: Diff) {
	const rows = new Map<string, Row>();
	const details: Finding[] = [];
	const compared = new Set<string>();
	function row(path: string) {
		let result = rows.get(path);
		if (!result) {
			result = { path, count: 0, lost: 0, kinds: new Set() };
			rows.set(path, result);
		}
		return result;
	}
	for (const path of diff?.changes.keys() ?? []) row(path);
	return {
		compared,
		record(path: string, kind: Finding["kind"], weight: number) {
			const file = row(path);
			file.kinds.add(kind);
			if (kind === "lost") file.lost += weight;
			const index = file.count++;
			return path === q.path && index >= q.findingOffset && details.length < q.limit;
		},
		details,
		result() {
			const term = (q.search ?? "").trim().replaceAll("\\", "/").toLowerCase();
			const files = [...rows.values()].filter(
				(f) =>
					!term ||
					f.path.toLowerCase().includes(term) ||
					[...f.kinds].some((k) => k.includes(term.replaceAll(" ", "-"))),
			);
			const key = q.sort === "path" || q.sort === "lost" ? q.sort : "count";
			const direction = q.direction === "asc" ? 1 : -1;
			files.sort(
				(a, b) =>
					direction * (key === "path" ? a.path.localeCompare(b.path) : a[key] - b[key]) || a.path.localeCompare(b.path),
			);
			return {
				total: files.length,
				rows: files.slice(q.offset, q.offset + q.limit).map((f) => {
					const change = diff?.changes.get(f.path);
					return {
						...f,
						kinds: [...f.kinds],
						comparable: compared.has(f.path),
						change: change && {
							...change,
							hunkCount: change.hunks.length,
							hunks: change.hunks.slice(0, q.path === f.path ? 100 : 1),
						},
						details:
							q.path === f.path
								? details.map((finding, index) => ({ ...finding, ordinal: q.findingOffset + index }))
								: undefined,
					};
				}),
			};
		},
	};
}
