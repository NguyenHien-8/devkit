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

const KEYWORDS = new Set([
	"as",
	"async",
	"await",
	"break",
	"case",
	"catch",
	"class",
	"const",
	"continue",
	"default",
	"do",
	"else",
	"enum",
	"export",
	"extends",
	"false",
	"finally",
	"for",
	"foreach",
	"from",
	"function",
	"get",
	"if",
	"implements",
	"import",
	"in",
	"interface",
	"internal",
	"is",
	"let",
	"namespace",
	"new",
	"null",
	"of",
	"override",
	"private",
	"protected",
	"public",
	"readonly",
	"return",
	"set",
	"static",
	"switch",
	"this",
	"throw",
	"true",
	"try",
	"type",
	"typeof",
	"undefined",
	"using",
	"var",
	"virtual",
	"void",
	"while",
	"yield",
]);

export function basicTokenKind(token: string, lineComment: string) {
	if (token.startsWith(lineComment) || (lineComment === "//" && token.startsWith("/*"))) return "comment";
	if (/^['"`]/.test(token)) return "string";
	if (/^\d/.test(token)) return "number";
	if (KEYWORDS.has(token)) return "keyword";
}
