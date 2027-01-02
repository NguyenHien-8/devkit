import { lstat, realpath } from "node:fs/promises";
import { dirname, join, relative, resolve } from "node:path";
import { coverageReport } from "../domain/coverage.ts";
import { type Units, validateLocations } from "../domain/coverage-readers.ts";
import { validateJUnit } from "../domain/junit.ts";
import type { Provider } from "../domain/provider.ts";

import { ArtifactError, artifact, artifactFailure, sha256 } from "./artifact.ts";
import { assertOwner } from "./project.ts";

async function validateOwners(root: string, folders: Set<string>) {
	for (const folder of folders) {
		try {
			await assertOwner(root, folder);
		} catch {
			throw new ArtifactError("ownership", "invalid-owner");
		}
	}
}

export const bunReports: NonNullable<Provider["reports"]>["collect"] = async (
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
) => {
	let tested: string[] | undefined;
	let lcov: string | undefined;
	let evidence: ReturnType<typeof coverageReport> | undefined;

	raw.junit = await read("junit.xml");
	if (terminal.fileCount === undefined) problem("terminal", "parse", "missing-test-count");
	if (raw.junit && terminal.fileCount !== undefined) {
		let checkingFiles = false;
		try {
			const reported = validateJUnit(
				raw.junit,
				root,
				files,
				terminal.summary,
				terminal.fileCount,
				undefined,
				(cases, truncated) => {
					raw.cases = cases;
					raw.casesTruncated = truncated;
				},
			);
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

	return { tested, lcov, evidence };
};
