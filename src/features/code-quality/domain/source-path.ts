export type Prefix = { from: string; to: string };

// Interpret producer syntax before any host filesystem operation. Only drive
// letters are folded. Case and Unicode spelling of every segment stay exact.
function producer(raw: string) {
	if (typeof raw !== "string" || !raw.trim() || raw.length > 8192 || /[\0\r\n]/.test(raw))
		throw new Error("Invalid reported path.");
	const path = raw
		.replaceAll("\\", "/")
		.replace(/^([a-z]):\//, (_, drive: string) => drive.toUpperCase() + ":/")
		.replace(/^\.\//, "");
	const prefix = /^(?:[A-Z]:\/|\/\/|\/)/.exec(path)?.[0] ?? "";
	const rest = path.slice(prefix.length);
	if (
		!rest ||
		rest.includes(":") ||
		rest.split("/").some((p) => !p || p === ".." || p === "." || p.toLowerCase() === ".git") ||
		(prefix === "//" && (rest.split("/").length < 2 || rest.startsWith("?/")))
	)
		throw new Error("Unsafe source path.");
	return { path, absolute: !!prefix };
}

export function canonicalPath(path: string) {
	if (typeof path !== "string" || path.includes("\\") || path.startsWith("./") || producer(path).absolute)
		throw new Error("Use a canonical repository path.");
	return path;
}

export function pathResolver(sourceRoot?: string, prefixes: Prefix[] = []) {
	if (!Array.isArray(prefixes) || prefixes.length > 64) throw new Error("Invalid prefix mappings.");
	const rules = new Map<string, string>();
	for (const { from, to } of [...prefixes, ...(sourceRoot === undefined ? [] : [{ from: sourceRoot, to: "." }])]) {
		if (typeof from !== "string" || !from.trim() || /^[a-z]:$/i.test(from)) throw new Error("Invalid source prefix.");
		const folder = from.replace(/[\\/]+$/, "") + "/";
		const { path, absolute } = producer(folder + "file");
		if (!absolute && from === sourceRoot) throw new Error("Expected absolute source root.");
		const prefix = path.slice(0, -4);
		if (rules.has(prefix)) throw new Error("Ambiguous source prefix.");
		rules.set(prefix, to === "." ? "" : canonicalPath(to) + "/");
	}
	const ordered = [...rules].sort(([a], [b]) => b.length - a.length);
	return (raw: string) => {
		const { path, absolute } = producer(raw);
		for (const [prefix, to] of ordered)
			if (path.startsWith(prefix)) return { path: canonicalPath(to + path.slice(prefix.length)), prefix };
		if (absolute || sourceRoot !== undefined) throw new Error("Unmapped source path.");
		return { path };
	};
}
