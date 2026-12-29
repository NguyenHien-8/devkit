import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import { mkdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { FileSystem } from "../file-system/operations.ts";
import { resolveDevKitDirectory } from "../utils/devkit-directory.ts";

describe("resolveDevKitDirectory", () => {
	let testDir: string;

	beforeEach(async () => {
		testDir = join(tmpdir(), `devkit-directory-test-${Date.now()}`);
		await mkdir(testDir, { recursive: true });
	});

	afterEach(async () => {
		await rm(testDir, { recursive: true, force: true });
	});

	it.each([true, false])("reads legacy settings and saves canonical keys (mixed: %s)", async (mixed) => {
		const path = join(testDir, "devkit.config.yml");
		const settings = [
			"project_name: Example",
			...(mixed ? ["devkit_directory: current", "devkit_data_version: v3.0.0"] : []),
			'backlog_directory: "legacy" # data folder',
			"backlog_data_version: v2.0.2",
			"task_prefix: back",
			"custom: keep-me",
		];
		await writeFile(path, settings.join("\n"));
		const folder = mixed ? "current" : "legacy";
		const version = mixed ? "v3.0.0" : "v2.0.2";
		expect(resolveDevKitDirectory(testDir).devkitDir).toBe(folder);
		const fs = new FileSystem(testDir);
		const config = await fs.loadConfig();
		if (!config) throw new Error("Missing configuration");
		expect(config.dataVersion).toBe(version);
		expect(config.devkitDirectory).toBe(folder);
		await fs.saveConfig(config);
		const text = await Bun.file(path).text();
		expect(text).toContain("# data folder");
		const saved = Bun.YAML.parse(text);
		expect(saved).toMatchObject({
			devkit_directory: folder,
			devkit_data_version: version,
			task_prefix: "back",
			custom: "keep-me",
		});
		expect(saved).not.toHaveProperty("backlog_directory");
		expect(saved).not.toHaveProperty("backlog_data_version");
	});

	it("prefers root devkit.config.yml with devkit_directory for custom folders", async () => {
		await mkdir(join(testDir, "planning", "devkit-data", "tasks"), { recursive: true });
		await writeFile(
			join(testDir, "devkit.config.yml"),
			'project_name: "Test"\ndevkit_directory: "planning/devkit-data"\n',
		);

		const resolution = resolveDevKitDirectory(testDir);
		expect(resolution.source).toBe("custom");
		expect(resolution.configSource).toBe("root");
		expect(resolution.devkitDir).toBe("planning/devkit-data");
		expect(resolution.configPath).toBe(join(testDir, "devkit.config.yml"));
	});

	it.each(["devkit_directory", "backlog_directory"])(
		"keeps root devkit.config.yml canonical when the configured directory does not exist yet (%s)",
		async (key) => {
			await writeFile(join(testDir, "devkit.config.yml"), `project_name: "Test"\n${key}: "planning/devkit-data"\n`);

			const resolution = resolveDevKitDirectory(testDir);
			expect(resolution.source).toBe("custom");
			expect(resolution.configSource).toBe("root");
			expect(resolution.devkitDir).toBe("planning/devkit-data");
			expect(resolution.devkitPath).toBe(join(testDir, "planning", "devkit-data"));
			expect(resolution.configPath).toBe(join(testDir, "devkit.config.yml"));
		},
	);

	it("uses root devkit.config.yml with built-in devkit folder when devkit_directory is omitted", async () => {
		await mkdir(join(testDir, "devkit", "tasks"), { recursive: true });
		await writeFile(join(testDir, "devkit.config.yml"), 'project_name: "Test"\n');

		const resolution = resolveDevKitDirectory(testDir);
		expect(resolution.source).toBe("devkit");
		expect(resolution.configSource).toBe("root");
		expect(resolution.devkitDir).toBe("devkit");
		expect(resolution.configPath).toBe(join(testDir, "devkit.config.yml"));
	});

	it("falls back to folder-local config when root devkit.config.yml is absent", async () => {
		await mkdir(join(testDir, ".devkit", "tasks"), { recursive: true });
		await writeFile(join(testDir, ".devkit", "config.yml"), 'project_name: "Test"\n');

		const resolution = resolveDevKitDirectory(testDir);
		expect(resolution.source).toBe(".devkit");
		expect(resolution.configSource).toBe("folder");
		expect(resolution.devkitDir).toBe(".devkit");
		expect(resolution.configPath).toBe(join(testDir, ".devkit", "config.yml"));
	});

	it("falls back to folder-local config when root devkit.config.yml is invalid", async () => {
		await mkdir(join(testDir, ".devkit", "tasks"), { recursive: true });
		await writeFile(join(testDir, ".devkit", "config.yml"), 'project_name: "Test"\n');
		await writeFile(join(testDir, "devkit.config.yml"), 'name: "placeholder"\n');

		const resolution = resolveDevKitDirectory(testDir);
		expect(resolution.source).toBe(".devkit");
		expect(resolution.configSource).toBe("folder");
		expect(resolution.devkitDir).toBe(".devkit");
		expect(resolution.configPath).toBe(join(testDir, ".devkit", "config.yml"));
	});

	it("prefers the built-in devkit folder that has a config marker", async () => {
		await mkdir(join(testDir, "devkit"), { recursive: true });
		await mkdir(join(testDir, ".devkit", "tasks"), { recursive: true });
		await writeFile(join(testDir, ".devkit", "config.yml"), 'project_name: "Test"\n');

		const resolution = resolveDevKitDirectory(testDir);
		expect(resolution.source).toBe(".devkit");
		expect(resolution.configSource).toBe("folder");
		expect(resolution.devkitDir).toBe(".devkit");
		expect(resolution.configPath).toBe(join(testDir, ".devkit", "config.yml"));
	});
});
