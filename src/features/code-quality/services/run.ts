import { existsSync } from "node:fs";
import { lstat, mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, relative, sep } from "node:path";
import type { Core } from "../../../app/devkit.ts";
import { coverageReport, type LineMap, mergeLines } from "../domain/coverage.ts";
import { type Check, normalize, type Output } from "../domain/reports.ts";
import { execute } from "./execute.ts";
import { type Invocation, testPlan } from "./profiles.ts";
import { inputs, qualitySource, revision } from "./scope.ts";

type Request = { check: Check; allowExecution: boolean; file?: string; profile?: string; coverage?: boolean };
type Status = "passed" | "failed" | "unavailable" | "invalid-report" | "error" | "cancelled" | "stale";

async function resolveTool(core: Core, root: string, request: Request) {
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

async function invoke(
	root: string,
	bin: string,
	pass: Invocation,
	check: Check,
	coverage: boolean,
	signal: AbortSignal,
) {
	const folder = coverage ? await mkdtemp(join(tmpdir(), "devkit-quality-")) : undefined;
	const args = [bin, ...pass.args];
	const started = performance.now();
	try {
		if (folder) args.push("--coverage-reporter=lcov", "--coverage-dir=" + folder);
		const raw = await execute(root, args, signal, pass.env);
		const output = { name: pass.name, raw, durationMs: Math.round(performance.now() - started) };
		let lcov: string | undefined;
		if (folder && !signal.aborted) {
			const path = join(folder, "lcov.info");
			const info = await lstat(path).catch(() => undefined);
			if (info?.isFile() && info.nlink === 1) lcov = await readFile(path, "utf8");
		}
		const lines: LineMap = new Map();
		let report: ReturnType<typeof normalize> = { findings: [], summary: {} };
		try {
			report = normalize(check, raw);
			const evidence = coverage ? coverageReport(lcov ?? "", root, lines) : undefined;
			const failed = Boolean(raw.exitCode || report.summary.errors || report.summary.failed);
			return {
				lines,
				result: {
					...output,
					...report,
					coverage: evidence,
					invalidLcov: undefined,
					status: failed ? ("failed" as const) : ("passed" as const),
				},
			};
		} catch {
			return {
				lines,
				result: {
					...output,
					status: "invalid-report" as const,
					coverage: undefined,
					invalidLcov: lcov,
					...report,
				},
			};
		}
	} finally {
		if (folder) await rm(folder, { recursive: true, force: true });
	}
}

export async function runQuality(core: Core, request: Request, signal: AbortSignal) {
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
	let fingerprint: string | undefined;
	let version: string | null = null;
	let probe: Output | undefined;
	let plan: Output | undefined;
	const runs: Awaited<ReturnType<typeof invoke>>[] = [];
	const finish = (status: Status, reason?: string) => {
		const single = profile ? undefined : runs[0]?.result;
		const summary: Record<string, number> = {};
		for (const { result } of runs)
			for (const [key, n] of Object.entries(result.summary)) summary[key] = (summary[key] ?? 0) + n;
		let issue: string | undefined;
		if (status !== "passed") issue = status;
		else if (!before?.head) issue = "unversioned";
		else if (runs.some((r) => r.result.coverage?.excluded.length)) issue = "unresolved-source";
		const aggregate = profile && coverage && !issue ? mergeLines(runs.map((r) => r.lines)) : undefined;
		if (profile && coverage && !issue && !aggregate) issue = "incompatible-coverage";
		const evidence = {
			verified: !issue,
			reusable: !issue && !before?.dirty,
			inputs: fingerprint,
			reason: issue ?? (before?.dirty ? "dirty" : undefined),
		};
		return {
			check,
			tool: check === "biome" ? "biome" : "bun",
			version,
			revision: before,
			scope: { project, file, profile, coverage: Boolean(coverage) },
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
		};
	};
	try {
		signal.throwIfAborted();
		before = await revision(core, root);
		const tool = await resolveTool(core, root, request);
		if (!tool) return finish("unavailable", "Missing local tool, configuration or requested script.");
		fingerprint = await inputs(core, root, tool.bin, file);
		probe = await execute(root, [tool.bin, "--version"], signal);
		if (signal.aborted) return finish("cancelled");
		if (probe.incomplete || probe.exitCode !== 0) return finish("error", "Tool version probe failed.");
		version = probe.stdout.trim().replace(/^Version:\s*/, "");
		if (!/^\d+\.\d+\.\d+(?:[-+][\w.+-]+)?$/.test(version)) return finish("invalid-report", "Invalid tool version.");
		if (tool.pinned && version !== tool.pinned)
			return finish("unavailable", "Bun version differs from packageManager.");
		let passes: Invocation[] = [{ name: check, args: tool.args }];
		if (profile) {
			plan = await execute(root, [tool.bin, ...tool.args], signal);
			if (signal.aborted) return finish("cancelled");
			if (plan.incomplete || plan.exitCode) return finish("error", "Profile discovery failed.");
			try {
				passes = await testPlan(core, root, plan.stdout);
			} catch {
				return finish("invalid-report", "Invalid or out-of-scope test profile.");
			}
		}
		let selection: Invocation[] | undefined;
		async function unchanged(bin: string) {
			const after = await qualitySource(core);
			return (
				after.project === project &&
				after.root === root &&
				JSON.stringify(before) === JSON.stringify(await revision(core, root)) &&
				fingerprint === (await inputs(core, root, bin, file, selection))
			);
		}
		if (profile && !(await unchanged(tool.bin).catch(() => false)))
			return finish("stale", "Inputs changed during profile discovery.");
		if (profile) {
			selection = passes;
			fingerprint = await inputs(core, root, tool.bin, file, selection);
		}
		for (const pass of passes) {
			if (signal.aborted) return finish("cancelled");
			runs.push(await invoke(root, tool.bin, pass, check, Boolean(coverage), signal));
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
