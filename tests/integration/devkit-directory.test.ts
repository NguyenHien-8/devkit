import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import { mkdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { resolveDevKitDirectory } from "../../src/infrastructure/storage/devkit-directory.ts";
import { FileSystem } from "../../src/infrastructure/storage/operations.ts";
import { DEVKIT_DATA_VERSION } from "../../src/shared/constants/index.ts";

describe("resolveDevKitDirectory", () => {
	let testDir: string;

	beforeEach(async () => {
		testDir = join(tmpdir(), `devkit-directory-test-${Date.now()}`);
		await mkdir(testDir, { recursive: true });
	});

	afterEach(async () => {
		await rm(testDir, { recursive: true, force: true });
	});

	it.each(["current", "planning/data"])("preserves DevKit settings and custom keys (%s)", async (folder) => {
		const version = DEVKIT_DATA_VERSION;
		const path = join(testDir, "devkit.config.yml");
		const settings = [
			"project_name: Example",
			`devkit_directory: "${folder}" # data folder`,
			`devkit_data_version: ${version}`,
			"task_prefix: dev",
			"custom: keep-me",
		];
		await writeFile(path, settings.join("\n"));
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
			task_prefix: "dev",
			custom: "keep-me",
		});
	});

	it("prefers root devkit.config.yml with devkit_directory for custom folders", async () => {
		await mkdir(join(testDir, "planning", "devkit-data", "tasks"), { recursive: true });
		await writeFile(
			join(testDir, "devkit.config.yml"),
			'devkit_data_version: v2.2.0\nproject_name: "Test"\ndevkit_directory: "planning/devkit-data"\n',
		);

		const resolution = resolveDevKitDirectory(testDir);
		expect(resolution.source).toBe("custom");
		expect(resolution.configSource).toBe("root");
		expect(resolution.devkitDir).toBe("planning/devkit-data");
		expect(resolution.configPath).toBe(join(testDir, "devkit.config.yml"));
	});

	it.each(["planning/devkit-data", "custom"])(
		"keeps root devkit.config.yml canonical when the configured directory does not exist yet (%s)",
		async (folder) => {
			await writeFile(
				join(testDir, "devkit.config.yml"),
				`devkit_data_version: v2.2.0\nproject_name: "Test"\ndevkit_directory: "${folder}"\n`,
			);

			const resolution = resolveDevKitDirectory(testDir);
			expect(resolution.source).toBe("custom");
			expect(resolution.configSource).toBe("root");
			expect(resolution.devkitDir).toBe(folder);
			expect(resolution.devkitPath).toBe(join(testDir, folder));
			expect(resolution.configPath).toBe(join(testDir, "devkit.config.yml"));
		},
	);

	it("uses root devkit.config.yml with built-in devkit folder when devkit_directory is omitted", async () => {
		await mkdir(join(testDir, "devkit", "tasks"), { recursive: true });
		await writeFile(join(testDir, "devkit.config.yml"), 'devkit_data_version: v2.2.0\nproject_name: "Test"\n');

		const resolution = resolveDevKitDirectory(testDir);
		expect(resolution.source).toBe("devkit");
		expect(resolution.configSource).toBe("root");
		expect(resolution.devkitDir).toBe("devkit");
		expect(resolution.configPath).toBe(join(testDir, "devkit.config.yml"));
	});

	it("falls back to folder-local config when root devkit.config.yml is absent", async () => {
		await mkdir(join(testDir, ".devkit", "tasks"), { recursive: true });
		await writeFile(join(testDir, ".devkit", "config.yml"), 'devkit_data_version: v2.2.0\nproject_name: "Test"\n');

		const resolution = resolveDevKitDirectory(testDir);
		expect(resolution.source).toBe(".devkit");
		expect(resolution.configSource).toBe("folder");
		expect(resolution.devkitDir).toBe(".devkit");
		expect(resolution.configPath).toBe(join(testDir, ".devkit", "config.yml"));
	});

	it("refuses a missing root schema even when a valid folder config exists", async () => {
		await mkdir(join(testDir, ".devkit", "tasks"), { recursive: true });
		await writeFile(join(testDir, ".devkit", "config.yml"), 'devkit_data_version: v2.2.0\nproject_name: "Test"\n');
		await writeFile(join(testDir, "devkit.config.yml"), 'name: "placeholder"\n');

		const resolution = resolveDevKitDirectory(testDir);
		expect(resolution.source).toBe(".devkit");
		expect(resolution.configSource).toBe("root");
		expect(resolution.devkitDir).toBe(".devkit");
		expect(resolution.configPath).toBe(join(testDir, "devkit.config.yml"));
		await expect(new FileSystem(testDir).loadConfig()).rejects.toThrow("devkit_data_version");
	});

	it("prefers the built-in devkit folder that has a config marker", async () => {
		await mkdir(join(testDir, "devkit"), { recursive: true });
		await mkdir(join(testDir, ".devkit", "tasks"), { recursive: true });
		await writeFile(join(testDir, ".devkit", "config.yml"), 'devkit_data_version: v2.2.0\nproject_name: "Test"\n');

		const resolution = resolveDevKitDirectory(testDir);
		expect(resolution.source).toBe(".devkit");
		expect(resolution.configSource).toBe("folder");
		expect(resolution.devkitDir).toBe(".devkit");
		expect(resolution.configPath).toBe(join(testDir, ".devkit", "config.yml"));
	});
});
