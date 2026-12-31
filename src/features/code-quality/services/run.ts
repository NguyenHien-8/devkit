import { existsSync } from "node:fs";
import { lstat, mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, relative, sep } from "node:path";
import type { Core } from "../../../app/devkit.ts";
import { type Check, coverageReport, normalize, type Output } from "../domain/reports.ts";
import { execute } from "./execute.ts";
import { qualitySource, revision } from "./scope.ts";

type Request = { check: Check; allowExecution: boolean; file?: string; coverage?: boolean };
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
	if (check === "types") {
		if (typeof manifest?.scripts?.["check:types"] !== "string" || !manifest.scripts["check:types"].trim()) return;
		return { bin: bun, args: ["--no-install", "run", "check:types"], pinned };
	}
	if (check !== "test") throw new Error("Unknown quality check.");
	const args = ["--no-install", "test"];
	if (file) {
		const { filePath } = await core.fs.resolveProjectFile(file);
		args.push("./" + relative(root, filePath).split(sep).join("/"));
	}
	return { bin: bun, args, pinned };
}

export async function runQuality(core: Core, request: Request, signal: AbortSignal) {
	if (!request.allowExecution)
		throw new Error("Only run trusted project tools and tests. Pass --allow-execution to authorize this check.");
	const { check, file, coverage } = request;
	if (check !== "test" && (file !== undefined || coverage)) throw new Error("Only test accepts --file or --coverage.");
	if (file !== undefined && !file.trim()) throw new Error("Specify a test file.");
	const start = performance.now();
	const { root, project } = await qualitySource(core);
	const before = await revision(core, root);
	let version: string | null = null;
	let probe: Output | undefined;
	let raw: Output | null = null;
	let report: ReturnType<typeof normalize> = { findings: [], summary: {} };
	let coverageEvidence: ReturnType<typeof coverageReport> | undefined;
	let lcov: string | undefined;
	let folder: string | undefined;
	const result = (status: Status, reason?: string) => ({
		check,
		tool: check === "biome" ? "biome" : "bun",
		version,
		revision: before,
		scope: { project, file, coverage: Boolean(coverage) },
		status,
		reason,
		durationMs: Math.round(performance.now() - start),
		...report,
		probe,
		raw,
		coverage: coverageEvidence,
		invalidLcov: coverageEvidence ? undefined : lcov,
	});
	try {
		signal.throwIfAborted();
		const tool = await resolveTool(core, root, request);
		if (!tool) return result("unavailable", "Missing local tool, configuration or check:types script.");
		probe = await execute(root, [tool.bin, "--version"], signal);
		if (signal.aborted) return result("cancelled");
		if (probe.exitCode !== 0) return result("error", "Tool version probe failed.");
		version = probe.stdout.trim().replace(/^Version:\s*/, "");
		if (!/^\d+\.\d+\.\d+(?:[-+][\w.+-]+)?$/.test(version)) return result("invalid-report", "Invalid tool version.");
		if (tool.pinned && version !== tool.pinned)
			return result("unavailable", "Bun version differs from packageManager.");

		if (coverage) {
			folder = await mkdtemp(join(tmpdir(), "devkit-quality-"));
			tool.args.push("--coverage-reporter=lcov", "--coverage-dir=" + folder);
		}
		raw = await execute(root, [tool.bin, ...tool.args], signal);
		if (signal.aborted) return result("cancelled");
		if (folder) {
			const path = join(folder, "lcov.info");
			const info = await lstat(path).catch(() => undefined);
			if (info?.isFile() && info.nlink === 1) lcov = await readFile(path, "utf8");
		}
		const after = await qualitySource(core).catch(() => null);
		if (
			after?.project !== project ||
			after.root !== root ||
			JSON.stringify(before) !== JSON.stringify(await revision(core, root))
		)
			return result("stale", "Project or source changed during the check.");
		try {
			report = normalize(check, raw);
			if (coverage) coverageEvidence = coverageReport(lcov ?? "");
		} catch {
			return result(
				raw.exitCode && !raw.stdout && !lcov ? "error" : "invalid-report",
				"Missing or invalid tool report. Inspect raw diagnostics.",
			);
		}
		if (signal.aborted) return result("cancelled");
		return result(raw.exitCode || report.summary.errors || report.summary.failed ? "failed" : "passed");
	} catch (error) {
		if (signal.aborted) return result("cancelled");
		return result("error", error instanceof Error ? error.message : "Check execution failed.");
	} finally {
		if (folder) await rm(folder, { recursive: true, force: true });
	}
}
