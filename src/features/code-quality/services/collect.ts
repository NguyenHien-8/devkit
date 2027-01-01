import { createHash } from "node:crypto";
import { lstat, mkdtemp, open, realpath, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, relative } from "node:path";
import { coverageReport, type LineMap } from "../domain/coverage.ts";
import { validateJUnit } from "../domain/junit.ts";
import type { Artifact, ExecutionPlan, Invocation, Provider } from "../domain/provider.ts";
import { type Diagnostics, normalize, type Output } from "../domain/reports.ts";
import { execute, type OutputBudget } from "./execute.ts";
import { assertOwner } from "./project.ts";
import { validateArgs } from "./selection.ts";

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
	provider: Provider,
	raw: Output,
	root: string,
	files: string[],
	folder: string | undefined,
	coverage: boolean,
	budget: OutputBudget,
) {
	const lines: LineMap = new Map();
	const errors: string[] = [];
	let terminal: Diagnostics = { findings: [], summary: {} };
	try {
		terminal = normalize(provider.parse, raw);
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
	if (provider.reports) {
		raw.junit = await read("junit.xml");
		if (terminal.fileCount === undefined) errors.push("Missing test file count.");
		if (raw.junit !== undefined && terminal.fileCount !== undefined) {
			try {
				const reported = validateJUnit(raw.junit, root, files, terminal.summary, terminal.fileCount);
				const folders = new Set<string>();
				for (const path of reported) {
					const absolute = join(root, path);
					if (relative(absolute, await realpath(absolute)) || !(await lstat(absolute)).isFile())
						throw new Error("Missing or aliased test file.");
					folders.add(dirname(absolute));
				}
				for (const folder of folders) await assertOwner(root, folder);
				tested = reported;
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
	const artifacts: Artifact[] = [];
	for (const kind of ["junit", "lcov", "stdout", "stderr"] as const) {
		const text = kind === "lcov" ? lcov : raw[kind];
		if (text !== undefined)
			artifacts.push({ kind, digest: createHash("sha256").update(text).digest("hex"), bytes: Buffer.byteLength(text) });
	}
	return {
		lines,
		tested,
		result: {
			artifacts,
			raw,
			findings,
			summary,
			status,
			coverage: evidence,
			invalidLcov: evidence ? undefined : lcov,
		},
	};
}

export async function invoke(
	root: string,
	{ provider, tool, coverage }: ExecutionPlan,
	pass: Invocation,
	signal: AbortSignal,
	budget: OutputBudget,
) {
	const folder = provider.reports ? await mkdtemp(join(tmpdir(), "devkit-quality-")) : undefined;
	try {
		const args = [...pass.args, ...(folder ? (provider.reports?.args(folder, coverage) ?? []) : [])];
		validateArgs(args);
		const started = performance.now();
		const raw = await execute(root, [tool.bin, ...args], signal, pass.env, budget);
		const durationMs = Math.round(performance.now() - started);
		const { lines, result, tested } = await collectResult(
			provider,
			raw,
			root,
			provider.reports?.files(pass) ?? [],
			signal.aborted ? undefined : folder,
			coverage,
			budget,
		);
		return { lines, tested, result: { name: pass.name, durationMs, ...result } };
	} finally {
		if (folder) await rm(folder, { recursive: true, force: true });
	}
}
