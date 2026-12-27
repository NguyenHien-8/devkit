import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import { mkdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { resolveBacklogDirectory } from "../utils/devkit-directory.ts";

describe("resolveBacklogDirectory", () => {
	let testDir: string;

	beforeEach(async () => {
		testDir = join(tmpdir(), `devkit-directory-test-${Date.now()}`);
		await mkdir(testDir, { recursive: true });
	});

	afterEach(async () => {
		await rm(testDir, { recursive: true, force: true });
	});

	it("prefers root devkit.config.yml with backlog_directory for custom folders", async () => {
		await mkdir(join(testDir, "planning", "devkit-data", "tasks"), { recursive: true });
		await writeFile(
			join(testDir, "devkit.config.yml"),
			'project_name: "Test"\nbacklog_directory: "planning/devkit-data"\n',
		);

		const resolution = resolveBacklogDirectory(testDir);
		expect(resolution.source).toBe("custom");
		expect(resolution.configSource).toBe("root");
		expect(resolution.backlogDir).toBe("planning/devkit-data");
		expect(resolution.configPath).toBe(join(testDir, "devkit.config.yml"));
	});

	it("keeps root devkit.config.yml canonical even when the configured devkit directory does not exist yet", async () => {
		await writeFile(
			join(testDir, "devkit.config.yml"),
			'project_name: "Test"\nbacklog_directory: "planning/devkit-data"\n',
		);

		const resolution = resolveBacklogDirectory(testDir);
		expect(resolution.source).toBe("custom");
		expect(resolution.configSource).toBe("root");
		expect(resolution.backlogDir).toBe("planning/devkit-data");
		expect(resolution.backlogPath).toBe(join(testDir, "planning", "devkit-data"));
		expect(resolution.configPath).toBe(join(testDir, "devkit.config.yml"));
	});

	it("uses root devkit.config.yml with built-in devkit folder when backlog_directory is omitted", async () => {
		await mkdir(join(testDir, "devkit", "tasks"), { recursive: true });
		await writeFile(join(testDir, "devkit.config.yml"), 'project_name: "Test"\n');

		const resolution = resolveBacklogDirectory(testDir);
		expect(resolution.source).toBe("devkit");
		expect(resolution.configSource).toBe("root");
		expect(resolution.backlogDir).toBe("devkit");
		expect(resolution.configPath).toBe(join(testDir, "devkit.config.yml"));
	});

	it("falls back to folder-local config when root devkit.config.yml is absent", async () => {
		await mkdir(join(testDir, ".devkit", "tasks"), { recursive: true });
		await writeFile(join(testDir, ".devkit", "config.yml"), 'project_name: "Test"\n');

		const resolution = resolveBacklogDirectory(testDir);
		expect(resolution.source).toBe(".devkit");
		expect(resolution.configSource).toBe("folder");
		expect(resolution.backlogDir).toBe(".devkit");
		expect(resolution.configPath).toBe(join(testDir, ".devkit", "config.yml"));
	});

	it("falls back to folder-local config when root devkit.config.yml is invalid", async () => {
		await mkdir(join(testDir, ".devkit", "tasks"), { recursive: true });
		await writeFile(join(testDir, ".devkit", "config.yml"), 'project_name: "Test"\n');
		await writeFile(join(testDir, "devkit.config.yml"), 'name: "placeholder"\n');

		const resolution = resolveBacklogDirectory(testDir);
		expect(resolution.source).toBe(".devkit");
		expect(resolution.configSource).toBe("folder");
		expect(resolution.backlogDir).toBe(".devkit");
		expect(resolution.configPath).toBe(join(testDir, ".devkit", "config.yml"));
	});

	it("prefers the built-in devkit folder that has a config marker", async () => {
		await mkdir(join(testDir, "devkit"), { recursive: true });
		await mkdir(join(testDir, ".devkit", "tasks"), { recursive: true });
		await writeFile(join(testDir, ".devkit", "config.yml"), 'project_name: "Test"\n');

		const resolution = resolveBacklogDirectory(testDir);
		expect(resolution.source).toBe(".devkit");
		expect(resolution.configSource).toBe("folder");
		expect(resolution.backlogDir).toBe(".devkit");
		expect(resolution.configPath).toBe(join(testDir, ".devkit", "config.yml"));
	});
});
