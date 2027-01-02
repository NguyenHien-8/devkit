import type { Policy } from "./provider.ts";

export type Source = { path: string; module: string; supported: boolean; language?: string; packageRoot?: string };
export const inventoryVersion = 2;
const filenames: Record<string, string> = {
	Makefile: "make",
	Dockerfile: "docker",
	Rakefile: "ruby",
	Jenkinsfile: "groovy",
};
const packageMarker =
	/(?:^|\/)(?:package\.json|go\.mod|Cargo\.toml|pyproject\.toml|pom\.xml|build\.gradle(?:\.kts)?|[^/]+\.csproj)$/;
export function packageOf(path: string, roots: ReadonlySet<string>) {
	for (let index = path.lastIndexOf("/"); index > 0; index = path.lastIndexOf("/", index - 1)) {
		const folder = path.slice(0, index);
		if (roots.has(folder)) return folder;
	}
	return ".";
}
function exclusion(path: string) {
	if (/(^|\/)(node_modules|vendor)\//.test(path)) return "vendor";
	if (/(^|\/)(tests?|fixtures|__tests__)\/|[._](test|spec)\./.test(path)) return "test";
	if (/(^|\/)(dist|coverage|generated|target|obj)\/|\.d\./.test(path)) return "generated";
	return "excluded";
}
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
	m: "objective-c",
	mm: "objective-cpp",
	cs: "csharp",
	kt: "kotlin",
	scala: "scala",
	swift: "swift",
	php: "php",
	rb: "ruby",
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
	excluded?: { path: string; reason: string }[],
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
		const match = exclude.find((g) => g.match(path));
		if ((include && !include.some((g) => g.match(path))) || match) {
			excluded?.push({
				path: file,
				reason: match
					? "exclude " +
						(policy.exclude?.[exclude.indexOf(match)] ??
							["generated, vendor, tests or fixtures", "test or declaration file"][exclude.indexOf(match)])
					: "outside include",
			});
			return [];
		}
		const ext = /\.([^./]+)$/.exec(path)?.[1]?.toLowerCase() ?? "";
		const name = path.slice(path.lastIndexOf("/") + 1);
		const language =
			policy.languages && Object.hasOwn(policy.languages, path)
				? policy.languages[path]
				: Object.hasOwn(extensions, ext)
					? extensions[ext]
					: Object.hasOwn(filenames, name)
						? filenames[name]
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
	return sourceInventory(paths, languages, policy, packageRoot).files;
}

type FileEvidence = Omit<Source, "supported"> &
	({ status: "unmeasured" | "unsupported" } | { status: "measured" | "uncovered"; lines: number; covered: number });

export function coverageInventory(
	files: Source[],
	records: ReadonlyMap<string, ReadonlyMap<number, boolean | number>>,
) {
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
	return {
		sources,
		totals,
		modules: moduleTotals(sources),
		lcov: output.length ? `${output.join("\n")}\n` : undefined,
	};
}

export function moduleTotals(sources: FileEvidence[]) {
	const modules = new Map<
		string,
		{
			lines: number;
			covered: number;
			eligible: number;
			measured: number;
			zeroHit: number;
			unmeasured: number;
			unsupported: number;
		}
	>();
	for (const s of sources) {
		const m = modules.get(s.module) ?? {
			lines: 0,
			covered: 0,
			eligible: 0,
			measured: 0,
			zeroHit: 0,
			unmeasured: 0,
			unsupported: 0,
		};
		if (s.status === "unsupported") m.unsupported++;
		else {
			m.eligible++;
			if ("lines" in s) {
				m.measured++;
				m.lines += s.lines;
				m.covered += s.covered;
				if (!s.covered) m.zeroHit++;
			} else m.unmeasured++;
		}
		modules.set(s.module, m);
	}
	return Object.fromEntries(modules);
}
export function sourceInventory(
	paths: string[],
	languages: readonly string[],
	policy: Parameters<typeof classifySources>[1] = {},
	packageRoot = ".",
) {
	const excluded: { path: string; reason: string }[] = [];
	const files: Source[] = [];
	const language = new Map<string, string>();
	for (const s of classifySources(paths, policy, packageRoot, excluded)) {
		if (s.language === "unknown" && !policy.include) excluded.push({ path: s.path, reason: "unclassified extension" });
		else {
			language.set(s.path, s.language);
			files.push({ path: s.path, module: s.module, supported: languages.includes(s.language) });
		}
	}
	const roots = new Set(
		paths.filter((p) => packageMarker.test(p) && p.includes("/")).map((p) => p.slice(0, p.lastIndexOf("/"))),
	);
	return {
		files,
		excluded: excluded.map((e) => ({
			...e,
			classification: e.reason === "unclassified extension" ? "unknown" : exclusion(e.path),
		})),
		language,
		roots,
	};
}
