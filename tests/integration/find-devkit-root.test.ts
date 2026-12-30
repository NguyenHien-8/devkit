import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import { mkdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { $ } from "bun";
import { clearProjectRootCache, findDevKitRoot } from "../../src/infrastructure/storage/find-devkit-root.ts";

describe("findDevKitRoot", () => {
	let testDir: string;

	beforeEach(async () => {
		testDir = join(tmpdir(), `devkit-root-test-${Date.now()}`);
		await mkdir(testDir, { recursive: true });
		clearProjectRootCache();
	});

	afterEach(async () => {
		clearProjectRootCache();
		await rm(testDir, { recursive: true, force: true });
	});

	it("should find root when devkit/ directory with config exists at start dir", async () => {
		await mkdir(join(testDir, "devkit", "tasks"), { recursive: true });
		await writeFile(join(testDir, "devkit", "config.yml"), "devkit_data_version: v2.2.0\nproject_name: Test\n");

		const result = await findDevKitRoot(testDir);
		expect(result).toBe(testDir);
	});

	it("should find root when .devkit/ directory with config exists at start dir", async () => {
		await mkdir(join(testDir, ".devkit", "tasks"), { recursive: true });
		await writeFile(join(testDir, ".devkit", "config.yml"), "devkit_data_version: v2.2.0\nproject_name: Test\n");

		const result = await findDevKitRoot(testDir);
		expect(result).toBe(testDir);
	});

	it("should NOT find root for bare devkit/ directory without config", async () => {
		await mkdir(join(testDir, "devkit", "tasks"), { recursive: true });

		const result = await findDevKitRoot(testDir);
		expect(result).toBeNull();
	});

	it("should find root from a subfolder", async () => {
		await mkdir(join(testDir, "devkit", "tasks"), { recursive: true });
		await writeFile(join(testDir, "devkit", "config.yml"), "devkit_data_version: v2.2.0\nproject_name: Test\n");

		const subfolder = join(testDir, "src", "components", "ui");
		await mkdir(subfolder, { recursive: true });

		const result = await findDevKitRoot(subfolder);
		expect(result).toBe(testDir);
	});

	it("should find root from deeply nested subfolder", async () => {
		await writeFile(join(testDir, "devkit.config.yml"), "devkit_data_version: v2.2.0\nproject_name: Test\n");

		// Create deeply nested subfolder
		const deepFolder = join(testDir, "a", "b", "c", "d", "e", "f");
		await mkdir(deepFolder, { recursive: true });

		const result = await findDevKitRoot(deepFolder);
		expect(result).toBe(testDir);
	});

	it("should return null when no devkit project found", async () => {
		// Create a folder with no devkit setup
		const emptyFolder = join(testDir, "empty");
		await mkdir(emptyFolder, { recursive: true });

		const result = await findDevKitRoot(emptyFolder);
		expect(result).toBeNull();
	});

	it("should prefer devkit/ directory over git root", async () => {
		await $`git init`.cwd(testDir).quiet();

		// Create devkit with config in a subfolder (simulating monorepo)
		const projectFolder = join(testDir, "packages", "my-project");
		await mkdir(join(projectFolder, "devkit", "tasks"), { recursive: true });
		await writeFile(join(projectFolder, "devkit", "config.yml"), "devkit_data_version: v2.2.0\nproject_name: Test\n");

		const searchDir = join(projectFolder, "src");
		await mkdir(searchDir, { recursive: true });

		const result = await findDevKitRoot(searchDir);
		expect(result).toBe(projectFolder);
	});

	it("should find git root with devkit as fallback", async () => {
		await $`git init`.cwd(testDir).quiet();
		await mkdir(join(testDir, "devkit", "tasks"), { recursive: true });
		await writeFile(join(testDir, "devkit", "config.yml"), "devkit_data_version: v2.2.0\nproject_name: Test\n");

		const subfolder = join(testDir, "packages", "lib");
		await mkdir(subfolder, { recursive: true });

		const result = await findDevKitRoot(subfolder);
		expect(result).toBe(testDir);
	});

	it("should not use git root if it has no devkit setup", async () => {
		// Initialize git repo WITHOUT devkit
		await $`git init`.cwd(testDir).quiet();

		// Create subfolder
		const subfolder = join(testDir, "src");
		await mkdir(subfolder, { recursive: true });

		const result = await findDevKitRoot(subfolder);
		expect(result).toBeNull();
	});

	it("should handle nested git repos - find nearest devkit root", async () => {
		await $`git init`.cwd(testDir).quiet();
		await mkdir(join(testDir, "devkit", "tasks"), { recursive: true });
		await writeFile(join(testDir, "devkit", "config.yml"), "devkit_data_version: v2.2.0\nproject_name: Outer\n");

		const innerProject = join(testDir, "packages", "inner");
		await mkdir(innerProject, { recursive: true });
		await $`git init`.cwd(innerProject).quiet();
		await mkdir(join(innerProject, "devkit", "tasks"), { recursive: true });
		await writeFile(join(innerProject, "devkit", "config.yml"), "devkit_data_version: v2.2.0\nproject_name: Inner\n");

		const innerSrc = join(innerProject, "src");
		await mkdir(innerSrc, { recursive: true });

		const result = await findDevKitRoot(innerSrc);
		expect(result).toBe(innerProject);
	});

	it("should handle devkit/ with config.yaml", async () => {
		// Create devkit structure with config.yaml instead of tasks/
		await mkdir(join(testDir, "devkit"), { recursive: true });
		await writeFile(join(testDir, "devkit", "config.yaml"), "devkit_data_version: v2.2.0\nproject_name: Test");

		const result = await findDevKitRoot(testDir);
		expect(result).toBe(testDir);
	});

	it("should find root when project root devkit.config.yml points to a custom devkit directory", async () => {
		await mkdir(join(testDir, "planning", "devkit", "tasks"), { recursive: true });
		await writeFile(
			join(testDir, "devkit.config.yml"),
			'devkit_data_version: v2.2.0\nproject_name: "Test"\ndevkit_directory: "planning/devkit"\n',
		);

		const result = await findDevKitRoot(testDir);
		expect(result).toBe(testDir);
	});

	it("rejects unversioned root configuration before project initialization", async () => {
		await writeFile(join(testDir, "devkit.config.yml"), 'name: "placeholder"\n');
		await expect(findDevKitRoot(testDir)).rejects.toThrow("devkit_data_version");
	});

	it("should not stop at nested custom devkit directories without a config marker", async () => {
		await mkdir(join(testDir, "planning", "devkit", "tasks"), { recursive: true });
		await writeFile(
			join(testDir, "devkit.config.yml"),
			'devkit_data_version: v2.2.0\nproject_name: "Test"\ndevkit_directory: "planning/devkit"\n',
		);

		const nestedStart = join(testDir, "planning", "devkit", "tasks");
		const result = await findDevKitRoot(nestedStart);
		expect(result).toBe(testDir);
	});
});
