import { existsSync } from "node:fs";
import { lstat, mkdtemp, open, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, relative, sep } from "node:path";
import type { Core } from "../../../app/devkit.ts";
import { compatibleLines, coverageReport, type LineMap, lineSummary, outsideCheckout } from "../domain/coverage.ts";
import { coverageInventory, productionFiles } from "../domain/inventory.ts";
import { validateJUnit } from "../domain/junit.ts";
import { type Check, normalize, type Output } from "../domain/reports.ts";
import { defaultOutputBytes, execute, type OutputBudget } from "./execute.ts";
import { type Invocation, testPlan } from "./profiles.ts";
import { inputs, qualitySource, revision, sourcePaths } from "./scope.ts";

type Request = {
	timeoutMs?: number;
	maxOutputBytes?: number;
	check: Check;
	allowExecution: boolean;
	file?: string;
	profile?: string;
	coverage?: boolean;
};
type Status = "passed" | "failed" | "unavailable" | "invalid-report" | "error" | "cancelled" | "stale";

export async function resolveTool(core: Core, root: string, request: Pick<Request, "check" | "file" | "profile">) {
	const { check, file } = request;
	if (check === "biome") {
		const bin = join(root, "node_modules/.bin", process.platform === "win32" ? "biome.exe" : "biome");
		if (!existsSync(bin)) return;
		const { filePath } = await core.fs.resolveProjectFile(bin);
		const config = ["biome.json", "biome.jsonc"].find((name) => existsSync(join(root, name)));
		if (!config) return;
		await core.fs.resolveProjectFile(config);
		return {
			bin: filePath,
			args: ["check", "--config-path=" + config, "--reporter=json", "--max-diagnostics=none", "."],
		};
	}
	const local = join(root, "node_modules/.bin", process.platform === "win32" ? "bun.exe" : "bun");
	const bun = existsSync(local) ? (await core.fs.resolveProjectFile(local)).filePath : Bun.which("bun", { cwd: root });
	if (!bun) return;
	if (existsSync(join(root, "bunfig.toml"))) await core.fs.resolveProjectFile("bunfig.toml");
	const manifest = existsSync(join(root, "package.json"))
		? JSON.parse(await core.fs.readProjectFileText("package.json"))
		: undefined;
	const pinned =
		typeof manifest?.packageManager === "string"
			? /^bun@([\d.]+)(?:\+.*)?$/.exec(manifest.packageManager)?.[1]
			: undefined;
	if (check === "types" || request.profile) {
		const script = check === "types" ? "check:types" : "quality:plan:" + request.profile;
		if (typeof manifest?.scripts?.[script] !== "string" || !manifest.scripts[script].trim()) return;
		return { bin: bun, args: ["--no-install", "run", script], pinned };
	}
	if (check !== "test") throw new Error("Unknown quality check.");
	const args = ["--no-install", "test"];
	if (file) {
		const { filePath } = await core.fs.resolveProjectFile(file);
		args.push("./" + relative(root, filePath).split(sep).join("/"));
	}
	return { bin: bun, args, pinned };
}

async function readReport(path: string, budget: OutputBudget) {
	const info = await lstat(path).catch(() => undefined);
	if (!info?.isFile() || info.nlink !== 1) return;
	if (info.size > budget.remaining) {
		budget.exceeded = true;
		return;
	}
	const file = await open(path, "r");
	try {
		const current = await file.stat();
		if (!current.isFile() || current.nlink !== 1 || current.ino !== info.ino || current.dev !== info.dev) return;
		const bytes = Buffer.alloc(info.size);
		let offset = 0;
		while (offset < bytes.length) {
			const { bytesRead } = await file.read(bytes, offset, bytes.length - offset, offset);
			if (!bytesRead) return;
			offset += bytesRead;
		}
		if ((await file.stat()).size !== offset) return;
		budget.remaining -= offset;
		return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
	} finally {
		await file.close();
	}
}

// Keep each stage independent: a bad artifact cannot erase native output or terminal totals.
export async function collectResult(
	check: Check,
	raw: Output,
	root: string,
	files: string[],
	folder: string | undefined,
	coverage: boolean,
	budget: OutputBudget,
) {
	const lines: LineMap = new Map();
	const errors: string[] = [];
	let terminal: ReturnType<typeof normalize> = { findings: [], summary: {} };
	try {
		terminal = normalize(check, raw);
	} catch {
		errors.push("Invalid or incomplete tool output.");
	}
	async function read(name: string) {
		if (!folder || budget.exceeded) {
			errors.push("Missing " + name + ".");
			return;
		}
		try {
			const text = await readReport(join(folder, name), budget);
			if (text !== undefined) return text;
		} catch {
			// Keep I/O and decoding failures local to this artifact.
		}
		errors.push(budget.exceeded ? name + " exceeds output limit." : "Cannot read " + name + " as UTF-8.");
	}
	let tested: string[] | undefined;
	let lcov: string | undefined;
	let evidence: ReturnType<typeof coverageReport> | undefined;
	if (check === "test") {
		raw.junit = await read("junit.xml");
		if (raw.junit !== undefined && terminal.fileCount !== undefined) {
			try {
				tested = validateJUnit(raw.junit, root, files, terminal.summary, terminal.fileCount);
			} catch {
				errors.push("Invalid or inconsistent JUnit report.");
			}
		}
		if (coverage) {
			lcov = await read("lcov.info");
			if (lcov !== undefined) {
				try {
					evidence = coverageReport(lcov, root, lines);
				} catch {
					errors.push("Invalid LCOV report.");
				}
			}
		}
	}
	if (budget.exceeded) {
		raw.incomplete = true;
		raw.limitExceeded = true;
	}
	const { findings, summary } = terminal;
	const failed = Boolean(raw.exitCode || summary.errors || summary.failed);
	const status: "invalid-report" | "failed" | "passed" =
		errors.length || raw.incomplete ? "invalid-report" : failed ? "failed" : "passed";
	if (errors.length) raw.reportErrors = errors;
	return {
		lines,
		tested,
		result: {
			raw,
			findings,
			summary,
			status,
			coverage: evidence,
			invalidLcov: evidence ? undefined : lcov,
		},
	};
}

async function invoke(
	root: string,
	bin: string,
	pass: Invocation,
	check: Check,
	coverage: boolean,
	signal: AbortSignal,
	budget: OutputBudget,
) {
	const folder = check === "test" ? await mkdtemp(join(tmpdir(), "devkit-quality-")) : undefined;
	const args = [bin, ...pass.args];
	const started = performance.now();
	try {
		if (folder) {
			args.push("--reporter=junit", "--reporter-outfile=" + join(folder, "junit.xml"));
			if (coverage) args.push("--coverage-reporter=lcov", "--coverage-dir=" + folder);
		}
		const raw = await execute(root, args, signal, pass.env, budget);
		const durationMs = Math.round(performance.now() - started);
		const { lines, result, tested } = await collectResult(
			check,
			raw,
			root,
			pass.args.filter((arg) => arg.startsWith("./")),
			signal.aborted ? undefined : folder,
			coverage,
			budget,
		);
		return { lines, tested, result: { name: pass.name, durationMs, ...result } };
	} finally {
		if (folder) await rm(folder, { recursive: true, force: true });
	}
}

export async function runQuality(core: Core, request: Request, cancel: AbortSignal) {
	const timeout = request.timeoutMs ?? 3600000;
	const remaining = request.maxOutputBytes ?? defaultOutputBytes;
	for (const value of [timeout, remaining])
		if (!Number.isSafeInteger(value) || value < 1 || value > 2147483647)
			throw new Error("Quality limits must be positive integers up to 2147483647.");
	const deadline = new AbortController();
	const timer = setTimeout(() => deadline.abort(), timeout);
	try {
		return await checkProject(core, request, AbortSignal.any([cancel, deadline.signal]), deadline.signal, {
			remaining,
		});
	} finally {
		clearTimeout(timer);
	}
}

async function checkProject(
	core: Core,
	request: Request,
	signal: AbortSignal,
	deadline: AbortSignal,
	budget: OutputBudget,
) {
	if (!request.allowExecution)
		throw new Error("Only run trusted project tools and tests. Pass --allow-execution to authorize this check.");
	const { check, file, profile, coverage } = request;
	if (check !== "test" && (file !== undefined || profile !== undefined || coverage))
		throw new Error("Only test accepts --file, --profile or --coverage.");
	if (file !== undefined && !file.trim()) throw new Error("Specify a test file.");
	if (profile !== undefined && (file !== undefined || !/^[a-zA-Z0-9][\w-]*$/.test(profile)))
		throw new Error("Choose one named profile or one file.");
	const start = performance.now();
	const { root, project } = await qualitySource(core);
	let before: Awaited<ReturnType<typeof revision>> = null;
	let observed: Awaited<ReturnType<typeof inputs>> | undefined;
	let version: string | null = null;
	let probe: Output | undefined;
	let plan: Output | undefined;
	let selection: Invocation[] | undefined;
	let sources: ReturnType<typeof productionFiles> | undefined;
	const runs: Awaited<ReturnType<typeof invoke>>[] = [];
	const finish = (outcome: Status, detail?: string) => {
		const status: Status = deadline.aborted || budget.exceeded ? "error" : signal.aborted ? "cancelled" : outcome;
		const reason = deadline.aborted
			? "Quality deadline exceeded."
			: budget.exceeded
				? "Quality output limit exceeded."
				: detail;
		const single = profile ? undefined : runs[0]?.result;
		const summary: Record<string, number> = {};
		for (const { result } of runs)
			for (const [key, n] of Object.entries(result.summary)) summary[key] = (summary[key] ?? 0) + n;
		let issue: string | undefined;
		if (status !== "passed") issue = status;
		else if (!before?.head) issue = "unversioned";
		else if (before.submodules) issue = "unverified-submodules";
		const excluded = runs.flatMap((r) => r.result.coverage?.excluded ?? []);
		if (!issue && excluded.some((path) => !outsideCheckout(root, path))) issue = "unresolved-source";
		const lines = coverage && !issue ? compatibleLines(runs.map((r) => r.lines)) : undefined;
		if (lines?.incompatible.length) issue = "incompatible-coverage";
		const inventory =
			lines && sources ? { ...coverageInventory(sources, lines.merged), incompatible: lines.incompatible } : undefined;
		// A project-only inventory cannot certify the whole invocation.
		if (!issue && excluded.length) issue = "unresolved-source";
		const aggregate = profile && !issue && lines ? lineSummary(lines.merged) : undefined;
		const limitations = [...(observed?.limitations ?? [])];
		if (before?.submodules) limitations.push("unverified-submodules");
		if (before?.ignored) limitations.push("ignored-paths");
		const evidence = {
			verified: !issue,
			reusable: !issue && !before?.dirty && !limitations.length,
			inputs: observed?.fingerprint,
			limitations,
			reason: issue ?? (before?.dirty ? "dirty" : limitations.length ? "unverified-inputs" : undefined),
		};
		return {
			check,
			tool: check === "biome" ? "biome" : "bun",
			version,
			revision: before,
			scope: {
				project,
				file,
				profile,
				coverage: Boolean(coverage),
				selection: observed?.selection,
				files: profile ? undefined : runs[0]?.tested,
			},
			status,
			reason,
			evidence,
			durationMs: Math.round(performance.now() - start),
			findings: runs.flatMap((r) => r.result.findings),
			summary,
			probe,
			plan,
			raw: single?.raw ?? null,
			coverage: single?.coverage,
			invalidLcov: single?.invalidLcov,
			invocations: profile ? runs.map((r) => r.result) : undefined,
			aggregate,
			inventory,
		};
	};
	try {
		signal.throwIfAborted();
		before = await revision(root, signal);
		if (coverage && before?.head) sources = productionFiles(await sourcePaths(root, signal));
		const tool = await resolveTool(core, root, request);
		if (!tool) return finish("unavailable", "Missing local tool, configuration or requested script.");
		observed = await inputs(core, root, tool.bin, file, undefined, check, signal);
		probe = await execute(root, [tool.bin, "--version"], signal, {}, budget);
		if (signal.aborted) return finish("cancelled");
		if (probe.incomplete || probe.exitCode !== 0) return finish("error", "Tool version probe failed.");
		version = probe.stdout.trim().replace(/^Version:\s*/, "");
		if (!/^\d+\.\d+\.\d+(?:[-+][\w.+-]+)?$/.test(version)) return finish("invalid-report", "Invalid tool version.");
		if (tool.pinned && version !== tool.pinned)
			return finish("unavailable", "Bun version differs from packageManager.");
		let passes: Invocation[] = [{ name: check, args: tool.args }];
		if (profile) {
			plan = await execute(root, [tool.bin, ...tool.args], signal, {}, budget);
			if (signal.aborted) return finish("cancelled");
			if (plan.incomplete || plan.exitCode) return finish("error", "Profile discovery failed.");
			try {
				passes = await testPlan(core, root, plan.stdout);
			} catch {
				return finish("invalid-report", "Invalid or out-of-scope test profile.");
			}
		}
		async function unchanged(bin: string) {
			const after = await qualitySource(core);
			return (
				after.project === project &&
				after.root === root &&
				JSON.stringify(before) === JSON.stringify(await revision(root, signal)) &&
				JSON.stringify(observed) === JSON.stringify(await inputs(core, root, bin, file, selection, check, signal))
			);
		}
		if (profile && !(await unchanged(tool.bin).catch(() => false)))
			return finish("stale", "Inputs changed during profile discovery.");
		if (profile) {
			selection = passes;
			observed = await inputs(core, root, tool.bin, file, selection, check, signal);
		}
		for (const pass of passes) {
			if (signal.aborted) return finish("cancelled");
			runs.push(await invoke(root, tool.bin, pass, check, Boolean(coverage), signal, budget));
			if (budget.exceeded) return finish("error");
			if (signal.aborted) return finish("cancelled");
			if (!(await unchanged(tool.bin).catch(() => false)))
				return finish("stale", "Project or check inputs changed or could no longer be verified.");
		}
		if (signal.aborted) return finish("cancelled");
		if (runs.some((r) => r.result.status === "invalid-report"))
			return finish("invalid-report", "Missing or invalid tool report. Inspect raw diagnostics.");
		return finish(runs.some((r) => r.result.status === "failed") ? "failed" : "passed");
	} catch (error) {
		if (signal.aborted) return finish("cancelled");
		return finish("error", error instanceof Error ? error.message : "Check execution failed.");
	}
}
