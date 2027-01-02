import { lstat, mkdtemp, realpath, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, relative, resolve } from "node:path";
import { coverageReport, type LineMap } from "../domain/coverage.ts";
import { ReportError, type Units, validateLocations } from "../domain/coverage-readers.ts";
import { validateJUnit } from "../domain/junit.ts";
import type { Artifact, ExecutionPlan, Invocation, Provider } from "../domain/provider.ts";
import { type Diagnostics, normalize, type Output } from "../domain/reports.ts";
import { ArtifactError, artifact, artifactFailure, sha256 } from "./artifact.ts";
import { execute, type OutputBudget } from "./execute.ts";
import { assertOwner } from "./project.ts";
import { validateArgs } from "./selection.ts";

async function validateOwners(root: string, folders: Set<string>) {
	for (const folder of folders) {
		try {
			await assertOwner(root, folder);
		} catch {
			throw new ArtifactError("ownership", "invalid-owner");
		}
	}
}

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
		terminal = normalize(provider.parse, raw);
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
	if (provider.reports) {
		raw.junit = await read("junit.xml");
		if (terminal.fileCount === undefined) problem("terminal", "parse", "missing-test-count");
		if (raw.junit && terminal.fileCount !== undefined) {
			let checkingFiles = false;
			try {
				const reported = validateJUnit(raw.junit, root, files, terminal.summary, terminal.fileCount);
				checkingFiles = true;
				const folders = new Set<string>();
				for (const path of reported) {
					const absolute = join(root, path);
					if (relative(absolute, await realpath(absolute)) || !(await lstat(absolute)).isFile())
						throw new ArtifactError("identity", "missing-or-aliased");
					folders.add(dirname(absolute));
				}
				await validateOwners(root, folders);
				tested = reported;
			} catch (error) {
				if (checkingFiles) problem("test-source", "identity", "invalid", artifactFailure("identity", error));
				else if (raw.junit.trim())
					problem(
						"junit.xml",
						"validate",
						raw.junit.includes("<testsuites") && !raw.junit.includes("</testsuites>")
							? "truncated"
							: "malformed-or-inconsistent",
						error,
					);
			}
		}
		if (coverage) {
			lcov = await read("lcov.info");
			if (lcov) {
				let checkingSources = false;
				try {
					const locations = new Map<string, Units>();
					evidence = coverageReport(lcov, root, lines, (file, path) => locations.set(path, file));
					checkingSources = true;
					await validateOwners(root, new Set([...lines.keys()].map((file) => dirname(resolve(root, file)))));
					for (const [path, file] of locations) {
						const code = await artifact(path, 16 * 1024 * 1024, undefined, signal);
						validateLocations(file, code);
						measurements.push({ ...file, path: relative(root, path).replaceAll("\\", "/"), content: sha256(code) });
					}
				} catch (error) {
					evidence = undefined;
					lines.clear();
					if (checkingSources) problem("coverage-source", "validate", "invalid-location", error);
					else if (lcov.trim())
						problem(
							"lcov.info",
							"validate",
							error instanceof Error && error.message.endsWith("Incomplete LCOV report.")
								? "truncated"
								: "malformed-or-inconsistent",
							error,
						);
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
		raw.reportErrors?.length || raw.incomplete ? "invalid-report" : failed ? "failed" : "passed";
	const artifacts: Artifact[] = [];
	for (const kind of ["junit", "lcov", "stdout", "stderr"] as const) {
		const text = kind === "lcov" ? lcov : raw[kind];
		if (text !== undefined) artifacts.push({ kind, digest: sha256(text), bytes: Buffer.byteLength(text) });
	}
	return {
		lines,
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
	const folder = provider.reports ? await createReportFolder() : undefined;
	let collected: Awaited<ReturnType<typeof collectResult>> | undefined;
	let durationMs: number;
	try {
		const args = [...pass.args, ...(folder ? (provider.reports?.args(folder, coverage) ?? []) : [])];
		validateArgs(args);
		const started = performance.now();
		const raw = await execute(root, [tool.bin, ...args], signal, pass.env, budget);
		durationMs = Math.round(performance.now() - started);
		collected = await collectResult(
			provider,
			raw,
			root,
			provider.reports?.files(pass) ?? [],
			folder,
			coverage,
			budget,
			signal,
		);
		if (capture && collected.result.coverage && collected.result.status !== "invalid-report") {
			try {
				await capture(collected.result.coverage.lcov);
			} catch (error) {
				recordProblem(raw, "lcov.info", artifactFailure("persist", error));
				collected.result.status = "invalid-report";
			}
		}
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
	return { ...collected, result: { name: pass.name, durationMs, ...collected.result } };
}
