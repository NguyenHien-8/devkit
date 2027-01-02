import { mkdtemp, realpath, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { coverageReport, LineMap } from "../domain/coverage.ts";
import { ReportError, type Units } from "../domain/coverage-readers.ts";

import type { Artifact, ExecutionPlan, Invocation, Provider } from "../domain/provider.ts";
import { type Diagnostics, normalize, type Output } from "../domain/reports.ts";
import { ArtifactError, artifact, artifactFailure, sha256 } from "./artifact.ts";
import { execute, type OutputBudget } from "./execute.ts";
import { nativeCoverage, nativeSteps } from "./native-collect.ts";

import { validateArgs } from "./selection.ts";

function recordProblem(raw: Output, artifact: string, detail: ArtifactError, category?: string) {
	raw.reportDiagnostics ??= [];
	raw.reportDiagnostics.push({
		artifact,
		operation: detail.operation,
		reason: detail.reason,
		...(category ? { category } : {}),
	});
	raw.reportErrors ??= [];
	raw.reportErrors.push(artifact + " " + detail.message);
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
	signal?: AbortSignal,
	native?: ExecutionPlan["tool"]["native"],
) {
	const lines: LineMap = new Map();
	function problem(artifact: string, operation: string, reason: string, error?: unknown) {
		recordProblem(
			raw,
			artifact,
			error instanceof ArtifactError ? error : new ArtifactError(operation, reason),
			error instanceof ReportError && reason !== "truncated" ? error.category : undefined,
		);
	}
	if (signal?.aborted || raw.incomplete)
		problem(
			"process",
			"execute",
			signal?.aborted
				? signal.reason?.name === "TimeoutError"
					? "timeout"
					: "cancelled"
				: raw.limitExceeded
					? "combined-limit"
					: "incomplete",
		);
	let terminal: Diagnostics = { findings: [], summary: {} };
	try {
		const test = raw.steps?.find((s) => s.phase === "test");
		if (!raw.steps || test) terminal = normalize(provider.parse, test ?? raw);
	} catch {
		problem("terminal", "parse", "invalid-or-incomplete");
	}
	async function read(name: string) {
		if (!folder || budget.exceeded) {
			problem(name, "read", budget.exceeded ? "combined-limit" : "unavailable");
			return;
		}
		try {
			const text = await artifact(join(folder, name), undefined, budget, signal);
			if (!text.trim()) {
				problem(name, "parse", "empty");
				return text;
			}
			return text;
		} catch (error) {
			problem(name, "read", "io-error", error);
		}
	}
	const measurements: (Units & { content: string })[] = [];
	let tested: string[] | undefined;
	let lcov: string | undefined;
	let evidence: ReturnType<typeof coverageReport> | undefined;
	let descriptor: Awaited<ReturnType<typeof nativeCoverage>> | undefined;
	if (native && coverage && folder && !raw.exitCode && !raw.incomplete && !signal?.aborted) {
		try {
			descriptor = await nativeCoverage(root, folder, native, lines, measurements, raw, budget, signal);
		} catch (error) {
			problem(native.report.file, "validate", "invalid-native-report", error);
		}
	}
	if (provider.reports)
		({ tested, lcov, evidence } = await provider.reports.collect(
			raw,
			root,
			files,
			terminal,
			coverage,
			lines,
			measurements,
			read,
			problem,
			signal,
		));
	if (budget.exceeded) {
		raw.incomplete = true;
		raw.limitExceeded = true;
	}
	const { findings, summary } = terminal;
	const failed = Boolean(raw.exitCode || summary.errors || summary.failed);
	const status: "invalid-report" | "failed" | "passed" =
		raw.reportErrors?.length || raw.incomplete ? "invalid-report" : failed ? "failed" : "passed";
	const artifacts: Artifact[] = [];
	if (raw.report !== undefined)
		artifacts.push({ kind: "coverage", digest: sha256(raw.report), bytes: Buffer.byteLength(raw.report) });
	for (const kind of ["junit", "lcov", "stdout", "stderr"] as const) {
		const text = kind === "lcov" ? lcov : raw[kind];
		if (text !== undefined) artifacts.push({ kind, digest: sha256(text), bytes: Buffer.byteLength(text) });
	}
	return {
		lines,
		descriptor: descriptor
			? { ...descriptor, executionDigest: sha256(JSON.stringify([summary, artifacts])) }
			: lcov
				? {
						format: "lcov" as const,
						digest: sha256(lcov),
						executionDigest: raw.junit ? sha256(raw.junit) : undefined,
						reportVersion: undefined,
					}
				: undefined,
		measurements,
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

export async function createReportFolder(base = tmpdir()) {
	try {
		return await mkdtemp(join(await realpath(base), "devkit-quality-"));
	} catch (error) {
		throw artifactFailure("create-directory", error);
	}
}

export async function invoke(
	root: string,
	{ provider, tool, coverage }: ExecutionPlan,
	pass: Invocation,
	signal: AbortSignal,
	budget: OutputBudget,
	capture?: (text: string) => Promise<void>,
) {
	const folder = provider.reports || tool.native ? await createReportFolder() : undefined;
	let collected: Awaited<ReturnType<typeof collectResult>> | undefined;
	let durationMs: number;
	let collectionMs: number;
	try {
		const args = [...pass.args, ...(folder ? (provider.reports?.args(folder, coverage) ?? []) : [])];
		validateArgs(args);
		const started = performance.now();
		const raw =
			tool.native && folder
				? await nativeSteps(root, tool.native, folder, signal, budget)
				: await execute(root, [tool.bin, ...args], signal, pass.env, budget);
		durationMs = Math.round(performance.now() - started);
		const collectionStart = performance.now();
		collected = await collectResult(
			provider,
			raw,
			root,
			provider.reports?.files(pass) ?? [],
			folder,
			coverage,
			budget,
			signal,
			tool.native,
		);
		if (capture && collected.result.coverage && collected.result.status !== "invalid-report") {
			try {
				await capture(collected.result.coverage.lcov);
			} catch (error) {
				recordProblem(raw, "lcov.info", artifactFailure("persist", error));
				collected.result.status = "invalid-report";
			}
		}
		collectionMs = performance.now() - collectionStart;
	} finally {
		if (folder)
			try {
				await rm(folder, { recursive: true, force: true });
			} catch (error) {
				// Preserve an earlier execution error when nothing was collected.
				if (collected) {
					recordProblem(collected.result.raw, "report-directory", artifactFailure("cleanup", error));
					collected.result.status = "invalid-report";
				}
			}
	}
	return { ...collected, result: { name: pass.name, durationMs, collectionMs, ...collected.result } };
}
