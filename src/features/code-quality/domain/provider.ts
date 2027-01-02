import type { Core } from "../../../app/devkit.ts";
import type { coverageReport, LineMap } from "./coverage.ts";
import type { Units } from "./coverage-readers.ts";
import type { Check, Diagnostics, Output } from "./reports.ts";

export const qualityVersion = 1;
export const capabilities = [
	"format-check",
	"format",
	"lint",
	"type-check",
	"test",
	"coverage",
	"static-analysis",
	"complexity",
	"code-smells",
	"duplication",
	"dependencies",
	"benchmark",
] as const;
export type Capability = (typeof capabilities)[number];
export type Selection = {
	schemaVersion?: typeof qualityVersion;
	check?: Check;
	capabilities?: readonly Capability[];
	provider?: string;
	packageRoot?: string;
	file?: string;
	profile?: string;
	coverage?: boolean;
};
export type QualityRequest = Selection & {
	allowExecution: boolean;
	timeoutMs?: number;
	maxOutputBytes?: number;
	persistCoverage?: boolean;
};
export type Invocation = { name: string; args: string[]; env?: Record<string, string | null> };
export type ProfileSelection = {
	digest: string;
	passes: { name: string; files: string[]; flags: string[] }[];
	executables: { path: string; bundle: boolean }[];
};
export type Project = { core: Core; root: string; source: string; project: string; policy: Policy };
export type Policy = import("./policy.ts").Profiles & {
	providers?: Partial<Record<Capability, string>>;
	modules?: Record<string, string>;
	languages?: Record<string, string>;
	include?: string[];
	exclude?: string[];
};
export type NativeStep = {
	stdoutReport?: boolean;
	phase: "build" | "test" | "collect" | "export";
	bin: string;
	args: string[];
	env?: Record<string, string | null>;
};
export type NativePlan = {
	steps: NativeStep[];
	report: {
		format: import("./coverage-readers.ts").ReportFormat;
		file: string;
		prefix?: string;
		roots?: string[];
		summaryMetric?: "lines" | "statements";
		attachment?: boolean;
		swift?: boolean;
	};
	assets?: string[];
	inputs?: string[];
	probes?: { bin: string; args: string[]; pattern: string }[];
	env?: Record<string, string | null>;
};
export type Tool = { native?: NativePlan; bin: string; args: string[]; produces?: Capability[]; pinned?: string };
export type InputCollector = {
	include: (path: string, external?: boolean) => Promise<string | undefined>;
	record: (value: unknown) => void;
	limit: (reason: string) => void;
	signal: AbortSignal;
	paths: () => Promise<string[]>;
};
export type Provider = {
	native?: boolean;
	matches?: (project: Project) => boolean;
	id: string;
	tool: string;
	capabilities: readonly Capability[];
	languages: readonly string[];
	requirements: string;
	independentPackages?: boolean;
	// Opt in only where the quality policy is separate from native inputs.
	separatePolicy?: boolean;
	discover: (project: Project, request: Selection) => Promise<Tool | undefined>;
	versionArgs?: string[];
	version: (output: Output) => string;
	parse: (output: Output) => Diagnostics;
	inputs: (
		project: Project,
		request: Selection,
		collector: InputCollector,
		selection?: ProfileSelection,
		passes?: Invocation[],
	) => Promise<void>;
	profile?: {
		parse: (project: Project, text: string) => Promise<Invocation[]>;
		select: (passes: Invocation[]) => ProfileSelection;
	};
	reports?: {
		collect(
			raw: Output,
			root: string,
			files: string[],
			terminal: Diagnostics,
			coverage: boolean,
			lines: LineMap,
			measurements: (Units & { content: string })[],
			read: (name: string) => Promise<string | undefined>,
			problem: (name: string, operation: string, reason: string, error?: unknown) => void,
			signal?: AbortSignal,
		): Promise<{ tested?: string[]; lcov?: string; evidence?: ReturnType<typeof coverageReport> }>;
		args: (folder: string, coverage: boolean) => string[];
		files: (pass: Invocation) => string[];
	};
};
export type ExecutionPlan = {
	version: typeof qualityVersion;
	provider: Provider;
	tool: Tool;
	capabilities: Capability[];
	coverage: boolean;
};
export type Status = "passed" | "failed" | "unavailable" | "invalid-report" | "error" | "cancelled" | "stale";
export type Artifact = { kind: "junit" | "lcov" | "coverage" | "stdout" | "stderr"; digest: string; bytes: number };
export type Evidence = {
	verified: boolean;
	reusable: boolean;
	inputs?: string;
	limitations: string[];
	reason?: string;
	reference?: string;
};
