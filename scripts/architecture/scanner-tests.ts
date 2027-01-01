import { mkdir, realpath, writeFile } from "node:fs/promises";
import { basename, join, relative } from "node:path";
import { artifact, sha256 } from "../../src/features/code-quality/services/artifact.ts";
import { campaignDirectory, ciContext } from "../ci/coverage-context.ts";
import { bunSuites, requireSuites, upgradeSuite } from "../ci/test-suites.ts";
import pin from "./upstream.json";

const root = "engines/groma/plugins/tests";

// The standalone and release jobs qualify the complete plugin suite on Linux x64.
// Only paired CI has already assigned the portable upgrade test to Architecture.
export function scannerTestPlan(ids: string[], host: string, pairedFull: boolean) {
	const suites = bunSuites(root);
	if (!ids.length || new Set(ids).size !== ids.length || ids.some((id) => !pin.scanners.includes(id)))
		throw new Error("Expected distinct supported scanner IDs");
	if (host === "linux-x64" && ids.length === pin.scanners.length) {
		requireSuites([upgradeSuite]);
		const files = suites.filter((file) => !pairedFull || file !== upgradeSuite);
		if (!files.length) throw new Error("No scanner qualification suites");
		return [{ files, args: ["--parallel=2", "--max-concurrency=1", "--timeout=20000"] }];
	}

	const selected = ids
		.flatMap((id) => {
			const matches = suites.filter((file) => {
				const name = basename(file).replace(/^scanner-/, "");
				return name.startsWith(`${id}-`) || name.startsWith(`${id}.`) || name.startsWith(`${id}_`);
			});
			if (!matches.length) throw new Error(`No suites for ${id}`);
			return matches;
		})
		.sort();
	if (ids.includes("vue") && !ids.includes("ruby")) selected.push(`${root}/ruby-vue.test.ts`);
	if (ids.some((id) => ["javascript", "typescript", "react", "php", "vue", "angular"].includes(id)))
		selected.push(`${root}/execution-evidence.test.ts`);

	const args = ["--max-concurrency=1", "--timeout=60000"];
	const passes = [{ files: selected, args }];
	const native = ["Python", "Swift", "Java", "Go", "Rust"].filter((name) => ids.includes(name.toLowerCase()));
	if (native.length)
		passes.push({
			files: [`${root}/execution-evidence-native.test.ts`],
			args: [...args, "-t", `^(${native.join("|")}) `],
		});
	if (ids.some((id) => id !== "r"))
		passes.push({
			files: [`${root}/scanner-fresh-checkout.test.ts`],
			args: [...args, "-t", `^(${ids.join("|")}) package scans`],
		});
	requireSuites(passes.flatMap(({ files }) => files));
	return passes;
}

// The plugin runner loads temporary builds and parent packages. Keep its native
// paths relative to the plugin workspace and separate from verified root LCOV.
export async function runScannerTests(
	passes: ReturnType<typeof scannerTestPlan>,
	run: (...args: string[]) => void,
	directory?: string,
	ids?: string[],
) {
	const cwd = "engines/groma/plugins";
	const completedPasses = [];
	let receipt: string | undefined;
	for (const { files, args } of passes) {
		const paths = files.map((file) => `./${relative(cwd, file).replaceAll("\\", "/")}`);
		// Name-filtered worker and checkout cases keep their native invocation.
		if (!directory || args.includes("-t")) {
			run("test", ...args, ...paths);
			completedPasses.push({ files, args, coverage: "uninstrumented" });
			continue;
		}
		const { revision, digest } = await import("../../src/features/code-quality/services/scope.ts");
		const checkout = await realpath(process.cwd());
		const out = await campaignDirectory(checkout, directory);
		const context = ids ? ciContext() : undefined;
		const before = await revision(checkout);
		if (!before?.head) throw new Error("Expected a versioned scanner checkout.");
		await mkdir(out);
		const junit = join(out, "junit.xml");
		let completed = false;
		try {
			run(
				"test",
				...args,
				...paths,
				"--reporter=junit",
				`--reporter-outfile=${junit}`,
				"--coverage-reporter=lcov",
				`--coverage-dir=${out}`,
			);
			completed = true;
			completedPasses.push({ files, args, coverage: "bun" });
			receipt = join(out, "execution.json");
		} finally {
			const after = await revision(checkout);
			const read = async (file: string) =>
				artifact(file)
					.then(sha256)
					.catch(() => undefined);
			const manifest = {
				schemaVersion: 1,
				context,
				finalContext: ids ? ciContext() : undefined,
				ids,
				selection: passes,
				completeSelection: ids?.length === pin.scanners.length,
				packageRoot: cwd,
				sourceMapping: "checkout-relative",
				junit: await read(junit),
				lcov: await digest(join(out, "lcov.info")).catch(() => undefined),
				verified: false,
				revision: before,
				after,
				bun: Bun.version,
				cwd,
				files,
				args,
				completed,
			};
			await writeFile(join(out, "manifest.json"), `${JSON.stringify(manifest, null, 2)}\n`, { flag: "wx" });
		}
		if (!(await Bun.file(junit).exists()) || !(await Bun.file(join(out, "lcov.info")).exists()))
			throw new Error("Missing native scanner report.");
	}
	if (receipt)
		await writeFile(receipt, JSON.stringify({ context: ids ? ciContext() : undefined, completedPasses }), {
			flag: "wx",
		});
}
