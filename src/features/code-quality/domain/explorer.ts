import { add, counter, type FileMetric, percent } from "./analytics.ts";

export const normalizeSearch = (s: string) =>
	s
		.trim()
		.replaceAll("\\", "/")
		.replace(/^\.\//, "")
		.replace(/\/{2,}/g, "/");
export function rankMatches(paths: string[], term: string) {
	const rank = (path: string) => {
		const p = path.toLowerCase();
		const name = p.slice(p.lastIndexOf("/") + 1);
		if (p === term) return 0;
		if (name === term) return 1;
		if (p.startsWith(term) || name.startsWith(term)) return 2;
		return 3;
	};
	return paths.sort((a, b) => rank(a) - rank(b) || a.localeCompare(b)).slice(0, 8);
}

export type Segment = {
	name: string;
	folder: boolean;
	hit: number;
	found: number;
	percent: number | null;
	children: Segment[];
};
// Keep denominators intact when a branch stops at the depth, width or node budget.
export function coverageHierarchy(files: FileMetric[], prefix: string) {
	let remaining = 160;
	function layer(items: FileMetric[], start: number, depth: number): Segment[] {
		const groups = new Map<string, { folder: boolean; sum: ReturnType<typeof counter>; files: FileMetric[] }>();
		for (const file of items) {
			if (!file.total?.found) continue;
			const end = file.path.indexOf("/", start);
			const key = end < 0 ? file.path : file.path.slice(0, end);
			const row = groups.get(key) ?? { folder: end >= 0, sum: counter(), files: [] };
			add(row.sum, file.total);
			row.files.push(file);
			groups.set(key, row);
		}
		const entries = [...groups]
			.sort(([a, x], [b, y]) => y.sum.found - x.sum.found || a.localeCompare(b))
			.slice(0, Math.min(remaining, depth === 0 ? 16 : 8));
		remaining -= entries.length;
		return entries.map(([name, { folder, sum, files }]) => ({
			name,
			folder,
			...sum,
			percent: percent(sum),
			children: folder && depth < 5 && remaining ? layer(files, name.length + 1, depth + 1) : [],
		}));
	}
	return layer(files, prefix.length, 0);
}
