/** Editors differ in how rows are counted and what an empty cell contains. */
export function markdownTableLines(bodyRows: number, columns: number, cell: string): string[] {
	const length = Math.max(1, Math.min(8, columns));
	const row = (value: (index: number) => string) =>
		"| " + Array.from({ length }, (_, i) => value(i)).join(" | ") + " |";
	return [
		row((i) => "Column " + (i + 1)),
		row(() => "---"),
		...Array.from({ length: bodyRows }, () => row(() => cell)),
	];
}

export function basicTokenKind(token: string, lineComment: string, keywords: ReadonlySet<string>) {
	if (token.startsWith(lineComment) || (lineComment === "//" && token.startsWith("/*"))) return "comment";
	if (/^['"`]/.test(token)) return "string";
	if (/^\d/.test(token)) return "number";
	if (keywords.has(token)) return "keyword";
}
