import { existsSync } from "node:fs";
import { join, relative, sep } from "node:path";
import type { Project, Provider } from "../domain/provider.ts";
import type { Output } from "../domain/reports.ts";
import { bunReports } from "../services/bun-collect.ts";
import { scopedFile } from "../services/project.ts";
import { biomeReport, testDiagnostics, typeDiagnostics } from "./diagnostics.ts";
import { javascriptInputs } from "./javascript-inputs.ts";
import { profileSelection, testPlan } from "./profiles.ts";

function version(output: Output) {
	const value = output.stdout.trim().replace(/^Version:\s*/, "");
	if (!/^\d+\.\d+\.\d+(?:[-+][\w.+-]+)?$/.test(value)) throw new Error("Invalid tool version.");
	return value;
}
function local(root: string, name: string) {
	return join(root, "node_modules/.bin", process.platform === "win32" ? name + ".exe" : name);
}
const javascript = ["javascript", "typescript"];
export const biome: Provider = {
	id: "biome",
	independentPackages: true,
	tool: "biome",
	capabilities: ["lint", "format-check"],
	languages: [...javascript, "json", "css"],
	requirements: "Local Biome binary and biome.json or biome.jsonc",
	async discover(project) {
		const { root } = project;
		const bin = local(root, "biome");
		if (!existsSync(bin)) return;
		const config = ["biome.json", "biome.jsonc"].find((name) => existsSync(join(root, name)));
		if (!config) return;
		await scopedFile(project, config);
		return {
			bin: await scopedFile(project, bin),
			produces: ["lint", "format-check"],
			args: ["check", "--config-path=" + config, "--reporter=json", "--max-diagnostics=none", "."],
		};
	},
	inputs: javascriptInputs("biome"),
	version,
	parse: biomeReport,
};

export async function bunTool(project: Project, script?: string, file?: string) {
	const { core, root } = project;
	const localBin = local(root, "bun");
	const bin = existsSync(localBin) ? await scopedFile(project, localBin) : Bun.which("bun", { cwd: root });
	if (!bin) return;
	if (existsSync(join(root, "bunfig.toml"))) await scopedFile(project, "bunfig.toml");
	const manifest = existsSync(join(root, "package.json"))
		? JSON.parse(await core.fs.readProjectFileText(await scopedFile(project, "package.json")))
		: undefined;
	const manager = manifest?.packageManager;
	const pinned =
		typeof manager === "string" ? /^bun@(\d+\.\d+\.\d+(?:-[\w.-]+)?)(?:\+.*)?$/.exec(manager)?.[1] : undefined;
	if (typeof manager === "string" && manager.startsWith("bun@") && !pinned)
		throw new Error("Invalid pinned Bun version.");
	if (script) {
		if (typeof manifest?.scripts?.[script] !== "string" || !manifest.scripts[script].trim()) return;
		return { bin, args: ["--no-install", "run", script], pinned };
	}
	const args = ["--no-install", "test"];
	if (file)
		args.push(
			"./" +
				relative(root, await scopedFile(project, file))
					.split(sep)
					.join("/"),
		);
	return { bin, args, pinned };
}
export const types: Provider = {
	id: "types",
	tool: "bun",
	capabilities: ["type-check"],
	languages: javascript,
	requirements: "Bun and a check:types project script",
	discover: (project) => bunTool(project, "check:types"),
	inputs: javascriptInputs("types"),
	version,
	parse: typeDiagnostics,
};
export const test: Provider = {
	id: "test",
	separatePolicy: true,
	tool: "bun",
	capabilities: ["test", "coverage"],
	languages: javascript,
	requirements: "Bun and, for a profile, a quality:plan:<name> script",
	discover: (project, { profile, file }) => bunTool(project, profile ? "quality:plan:" + profile : undefined, file),
	inputs: javascriptInputs("test"),
	version,
	parse: testDiagnostics,
	profile: { parse: testPlan, select: profileSelection },
	reports: {
		collect: bunReports,
		files: (pass) => pass.args.filter((arg) => arg.startsWith("./")),
		args: (folder, coverage) => [
			"--reporter=junit",
			"--reporter-outfile=" + join(folder, "junit.xml"),
			...(coverage ? ["--coverage-reporter=lcov", "--coverage-dir=" + folder] : []),
		],
	},
};
