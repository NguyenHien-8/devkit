import type { LineMap } from "./coverage.ts";
import type { Policy } from "./provider.ts";

type Source = { path: string; module: string; supported: boolean };
const extensions: Record<string, string> = {
	js: "javascript",
	mjs: "javascript",
	cjs: "javascript",
	jsx: "javascript",
	ts: "typescript",
	cts: "typescript",
	mts: "typescript",
	tsx: "typescript",
	rs: "rust",
	py: "python",
	go: "go",
	java: "java",
	c: "c",
	h: "c",
	cpp: "cpp",
	cc: "cpp",
	hpp: "cpp",
	cxx: "cpp",
	cs: "csharp",
	kt: "kotlin",
	scala: "scala",
	swift: "swift",
	dart: "dart",
	sh: "shell",
	bash: "shell",
	fish: "shell",
	ps1: "powershell",
};

export function classifySources(
	paths: string[],
	policy: Pick<Policy, "modules" | "languages" | "include" | "exclude"> = {},
	packageRoot = ".",
) {
	const modules = Object.entries(policy.modules ?? {}).sort(([a], [b]) => b.length - a.length);
	const include = policy.include?.map((glob) => new Bun.Glob(glob));
	const exclude = (
		policy.exclude ?? [
			"**/{node_modules,dist,coverage,vendor,generated,test,tests,__tests__,fixtures,target,obj,.git}/**",
			"**/*{.d,.test,_test,.spec,_spec}.*",
		]
	).map((glob) => new Bun.Glob(glob));
	return [...new Set(paths)].sort().flatMap((file) => {
		const path = packageRoot === "." ? file : packageRoot + "/" + file;
		if (/[\0\r\n\\]/.test(path) || path.startsWith("/") || path.split("/").some((p) => !p || p === ".." || p === "."))
			throw new Error("Invalid source identity.");
		if ((include && !include.some((g) => g.match(path))) || exclude?.some((g) => g.match(path))) return [];
		const ext = /\.([^./]+)$/.exec(path)?.[1]?.toLowerCase() ?? "";
		const language =
			policy.languages && Object.hasOwn(policy.languages, path)
				? policy.languages[path]
				: Object.hasOwn(extensions, ext)
					? extensions[ext]
					: undefined;
		const module = modules.find(([base]) => path.startsWith(base + "/"))?.[1] ?? policy.modules?.["."] ?? "project";
		return [{ path: file, module, language: language ?? "unknown" }];
	});
}

export function productionFiles(
	paths: string[],
	languages: readonly string[],
	policy: Pick<Policy, "modules" | "languages" | "include" | "exclude"> = {},
	packageRoot = ".",
): Source[] {
	return classifySources(paths, policy, packageRoot)
		.filter((s) => s.language !== "unknown" || policy.include)
		.map(({ path, module, language }) => ({ path, module, supported: languages.includes(language) }));
}

type FileEvidence = Omit<Source, "supported"> &
	({ status: "unmeasured" | "unsupported" } | { status: "measured" | "uncovered"; lines: number; covered: number });

export function coverageInventory(files: Source[], records: LineMap) {
	const totals = { measured: 0, uncovered: 0, unmeasured: 0, unsupported: 0, lines: 0, covered: 0 };
	const sources: FileEvidence[] = [];
	const output: string[] = [];
	for (const { path, module, supported } of files) {
		const lines = records.get(path);
		if (!supported || !lines?.size) {
			const status = supported ? "unmeasured" : "unsupported";
			totals[status]++;
			sources.push({ path, module, status });
			continue;
		}
		let covered = 0;
		output.push("TN:", `SF:${path}`);
		for (const line of [...lines.keys()].sort((a, b) => a - b)) {
			const hit = lines.get(line) ? 1 : 0;
			covered += hit;
			output.push(`DA:${line},${hit}`);
		}
		output.push(`LF:${lines.size}`, `LH:${covered}`, "end_of_record");
		const status = covered ? "measured" : "uncovered";
		totals[status]++;
		totals.lines += lines.size;
		totals.covered += covered;
		sources.push({ path, module, status, lines: lines.size, covered });
	}
	return { sources, totals, lcov: output.length ? `${output.join("\n")}\n` : undefined };
}
