import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { $ } from "bun";
import { FileSystem } from "../../src/infrastructure/storage/operations.ts";
import { DEVKIT_DATA_VERSION } from "../../src/shared/constants/index.ts";
import { getTestCliPath } from "../support/test-cli.ts";
import { createTestDirOutsideRepository, safeCleanup } from "../support/test-utils.ts";

describe("project data schema", () => {
	let root: string;
	const cli = (...args: string[]) => $`bun ${getTestCliPath()} ${args}`.cwd(root).quiet().nothrow();
	beforeEach(async () => {
		root = await createTestDirOutsideRepository("data-schema");
	});
	afterEach(async () => safeCleanup(root));

	it.each([
		"",
		"2",
		"v2.0.2",
		"v2.1.0",
		"v2.2.1",
		"v3.0.0",
		"null",
		"[v2.2.0]",
		"'v2.2.0 '",
		"v2.0.2\ndevkit_data_version: v2.2.0",
	])("refuses an unsupported or missing version without rewriting data (%s)", async (version) => {
		const file = join(root, "devkit/config.yml");
		const record = join(root, "devkit/tasks/task-1 - Keep.md");
		const original =
			"project_name: Keep\nfilesystem_only: true\n" + (version ? `devkit_data_version: ${version}\n` : "");
		const task = "---\nid: TASK-1\ntitle: Keep\nstatus: Open\n---\n\n## Description\n\nKeep\n";
		await Bun.write(file, original);
		await Bun.write(record, task);
		const result = await cli("doctor", "--fix", "--yes");
		expect(result.exitCode).not.toBe(0);
		expect(result.stderr.toString()).toContain("devkit_data_version");
		expect(result.stderr.toString()).toContain(DEVKIT_DATA_VERSION);
		expect(await readFile(file, "utf8")).toBe(original);
		expect(await readFile(record, "utf8")).toBe(task);
	});

	it("rejects malformed YAML and invalid UTF-8 in root config before creating a data directory", async () => {
		const file = join(root, "devkit.config.yml");
		for (const contents of [Buffer.from("project_name: [broken"), Buffer.from([0xff])]) {
			await Bun.write(file, contents);
			const result = await cli("init", "Example", "--defaults", "--no-git", "--no-agent-instructions");
			expect(result.exitCode).not.toBe(0);
			expect(await readFile(file)).toEqual(contents);
			expect(await Bun.file(join(root, "devkit/config.yml")).exists()).toBe(false);
		}
	});

	it("initializes new projects and rejects stale writes or reinitialization over incompatible data", async () => {
		const init = () => cli("init", "Example", "--defaults", "--no-git", "--no-agent-instructions");
		expect((await init()).exitCode).toBe(0);
		const fs = new FileSystem(root);
		const config = await fs.loadConfig();
		if (!config) throw new Error("Missing config");
		expect(config.dataVersion).toBe(DEVKIT_DATA_VERSION);
		const incompatible = "project_name: Other\ndevkit_data_version: v3.0.0\n";
		await Bun.write(fs.configFilePath, incompatible);
		await expect(fs.saveConfig(config)).rejects.toThrow("devkit_data_version");
		expect((await init()).exitCode).not.toBe(0);
		expect(await readFile(fs.configFilePath, "utf8")).toBe(incompatible);
	});
});
