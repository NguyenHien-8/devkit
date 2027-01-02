export type Check = "biome" | "types" | "test";
export type Output = {
	stdout: string;
	stderr: string;
	exitCode: number;
	incomplete?: boolean;
	junit?: string;
	cases?: import("./test-results.ts").Sample[];
	casesTruncated?: boolean;
	report?: string;
	steps?: (Pick<Output, "stdout" | "stderr" | "exitCode" | "incomplete"> & { phase: string; durationMs: number })[];
	reportErrors?: string[];
	reportDiagnostics?: { artifact: string; operation: string; reason: string; category?: string }[];
	limitExceeded?: boolean;
};
export type Finding = {
	severity: string;
	message: string;
	path?: string;
	line?: number;
	column?: number;
	rule?: string;
};

export function count(value: unknown): number {
	if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 0) throw new Error("Invalid report count.");
	return value;
}

export type Diagnostics = { findings: Finding[]; summary: Record<string, number>; fileCount?: number };
export function normalize(parse: (output: Output) => Diagnostics, output: Output): Diagnostics {
	if (output.incomplete) throw new Error("Output stream did not close.");
	return parse(output);
}
