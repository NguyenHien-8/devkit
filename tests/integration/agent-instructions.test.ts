import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import { mkdir, readdir, symlink } from "node:fs/promises";
import { join } from "node:path";
import { $ } from "bun";
import { Core } from "../../src/app/devkit.ts";
import { addAgentInstructions, CLI_AGENT_NUDGE, CLI_AGENT_NUDGE_VERSION } from "../../src/app/index.ts";
import { createUniqueTestDir, initializeTestProject, isWindows, safeCleanup } from "../support/test-utils.ts";

let TEST_DIR: string;
const currentBlock = `<!-- DEVKIT GUIDELINES START -->\n<!-- devkit-instructions-version: ${CLI_AGENT_NUDGE_VERSION} -->\n${CLI_AGENT_NUDGE}\n<!-- DEVKIT GUIDELINES END -->`;

describe("addAgentInstructions", () => {
	const itIfSymlinks = isWindows() ? it.skip : it;
	beforeEach(async () => {
		TEST_DIR = createUniqueTestDir("test-agent-instructions");
		await mkdir(TEST_DIR, { recursive: true });
	});

	afterEach(async () => {
		await safeCleanup(TEST_DIR);
	});

	it("creates only AGENTS.md when neither AGENTS.md nor CLAUDE.md exists", async () => {
		const results = await addAgentInstructions(TEST_DIR);

		expect(results).toEqual([
			{
				action: "created",
				fileName: "AGENTS.md",
				filePath: join(TEST_DIR, "AGENTS.md"),
			},
		]);
		const agents = await Bun.file(join(TEST_DIR, "AGENTS.md")).text();
		expect(agents).toContain("<!-- DEVKIT GUIDELINES START -->");
		expect(agents).toContain("<!-- DEVKIT GUIDELINES END -->");
		expect(agents).toContain(CLI_AGENT_NUDGE);
		expect(await readdir(TEST_DIR)).toEqual(["AGENTS.md"]);
	});

	it("updates only AGENTS.md when only AGENTS.md exists", async () => {
		await Bun.write(join(TEST_DIR, "AGENTS.md"), "Existing\n");
		const results = await addAgentInstructions(TEST_DIR);

		expect(results.map((result) => [result.fileName, result.action])).toEqual([["AGENTS.md", "updated"]]);
		const agents = await Bun.file(join(TEST_DIR, "AGENTS.md")).text();
		expect(agents.startsWith("Existing\n")).toBe(true);
		expect(agents).toContain(CLI_AGENT_NUDGE);
		expect(await Bun.file(join(TEST_DIR, "CLAUDE.md")).exists()).toBe(false);
	});

	it("creates AGENTS.md and appends to CLAUDE.md when only CLAUDE.md exists", async () => {
		await Bun.write(join(TEST_DIR, "CLAUDE.md"), "# Claude instructions\n");
		const results = await addAgentInstructions(TEST_DIR);

		expect(results.map((result) => [result.fileName, result.action])).toEqual([
			["AGENTS.md", "created"],
			["CLAUDE.md", "updated"],
		]);
		const agents = await Bun.file(join(TEST_DIR, "AGENTS.md")).text();
		const claude = await Bun.file(join(TEST_DIR, "CLAUDE.md")).text();
		expect(agents).toContain(CLI_AGENT_NUDGE);
		expect(claude.startsWith("# Claude instructions\n")).toBe(true);
		expect(claude).toContain(CLI_AGENT_NUDGE);
	});

	it("appends to both AGENTS.md and CLAUDE.md when both exist", async () => {
		await Bun.write(join(TEST_DIR, "AGENTS.md"), "# Agents\n");
		await Bun.write(join(TEST_DIR, "CLAUDE.md"), "# Claude\n");
		const results = await addAgentInstructions(TEST_DIR);

		expect(results.map((result) => [result.fileName, result.action])).toEqual([
			["AGENTS.md", "updated"],
			["CLAUDE.md", "updated"],
		]);
		expect(await Bun.file(join(TEST_DIR, "AGENTS.md")).text()).toContain(CLI_AGENT_NUDGE);
		expect(await Bun.file(join(TEST_DIR, "CLAUDE.md")).text()).toContain(CLI_AGENT_NUDGE);
	});

	it("auto-commit preserves unrelated staged work (BACK-563)", async () => {
		await $`git init`.cwd(TEST_DIR).quiet();

		const core = new Core(TEST_DIR);
		await initializeTestProject(core, "Agent Instructions Scope", true);
		await Bun.write(join(TEST_DIR, "UNRELATED.txt"), "baseline\n");
		await $`git add UNRELATED.txt`.cwd(TEST_DIR).quiet();
		await $`git commit -m "Add unrelated file"`.cwd(TEST_DIR).quiet();
		await Bun.write(join(TEST_DIR, "UNRELATED.txt"), "peer edit\n");
		await $`git add UNRELATED.txt`.cwd(TEST_DIR).quiet();

		await Bun.write(join(TEST_DIR, "CLAUDE.md"), "# Team Claude notes\n");
		await addAgentInstructions(TEST_DIR, core.git, ["CLAUDE.md"], true);

		const committed = await $`git show --name-only --pretty=format:`.cwd(TEST_DIR).text();
		expect(committed).toContain("CLAUDE.md");
		expect(committed).not.toContain("UNRELATED.txt");
		expect(await $`git diff --cached --name-only`.cwd(TEST_DIR).text()).toContain("UNRELATED.txt");
	});

	itIfSymlinks("auto-commits instruction files in each resolved repository", async () => {
		const externalRepo = createUniqueTestDir("test-agent-instructions-external");
		try {
			await mkdir(externalRepo, { recursive: true });
			for (const repo of [TEST_DIR, externalRepo]) {
				await $`git init -b main`.cwd(repo).quiet();
				await Bun.write(join(repo, "README.md"), "baseline\n");
				await $`git add README.md`.cwd(repo).quiet();
				await $`git commit -m baseline`.cwd(repo).quiet();
			}
			await Bun.write(join(externalRepo, "CLAUDE.md"), "# Shared Claude\n");
			await $`git add CLAUDE.md`.cwd(externalRepo).quiet();
			await $`git commit -m "Add shared Claude"`.cwd(externalRepo).quiet();
			await symlink(join(externalRepo, "CLAUDE.md"), join(TEST_DIR, "CLAUDE.md"));
			await $`git add CLAUDE.md`.cwd(TEST_DIR).quiet();
			await $`git commit -m "Add instruction symlink"`.cwd(TEST_DIR).quiet();

			const core = new Core(TEST_DIR);
			await addAgentInstructions(TEST_DIR, core.git, ["AGENTS.md", "CLAUDE.md"], true);

			expect(await $`git show --name-only --pretty=format:`.cwd(TEST_DIR).text()).toContain("AGENTS.md");
			expect(await $`git show --name-only --pretty=format:`.cwd(externalRepo).text()).toContain("CLAUDE.md");
			expect((await $`git status --short`.cwd(TEST_DIR).text()).trim()).toBe("");
			expect((await $`git status --short`.cwd(externalRepo).text()).trim()).toBe("");
		} finally {
			await safeCleanup(externalRepo);
		}
	});

	it("points agents to the guide for DevKit work and the CLI for record changes", async () => {
		await addAgentInstructions(TEST_DIR, undefined, ["AGENTS.md"]);
		const agents = await Bun.file(join(TEST_DIR, "AGENTS.md")).text();

		expect(agents).toMatch(/`devkit agent-instructions`.*DevKit work/i);
		expect(agents).toMatch(/`devkit <command> --help`.*CLI only/i);
		expect(agents).not.toContain("<CRITICAL_INSTRUCTION>");
	});

	it("reports unchanged guideline files when the selected block already exists", async () => {
		await addAgentInstructions(TEST_DIR, undefined, ["AGENTS.md"]);
		const results = await addAgentInstructions(TEST_DIR, undefined, ["AGENTS.md"]);

		expect(results).toEqual([
			{
				action: "unchanged",
				fileName: "AGENTS.md",
				filePath: join(TEST_DIR, "AGENTS.md"),
			},
		]);
	});

	it("preserves current and newer custom sections and incomplete markers during init", async () => {
		const agents = Bun.file(join(TEST_DIR, "AGENTS.md"));
		for (const version of [CLI_AGENT_NUDGE_VERSION, "9.0.0", "unknown"]) {
			const block = currentBlock
				.replace(CLI_AGENT_NUDGE_VERSION, version)
				.replace(CLI_AGENT_NUDGE, "Team instructions");
			await Bun.write(agents, block);
			await addAgentInstructions(TEST_DIR);
			expect(await agents.text()).toBe(block);
		}
		const stub = "<!-- DEVKIT GUIDELINES START -->\n<!-- devkit-instructions-version: 1.57.4 -->\n";
		await Bun.write(agents, stub);
		await addAgentInstructions(TEST_DIR);
		expect(await agents.text()).toBe(stub);
	});

	it("does not convert unversioned guidance", async () => {
		const file = join(TEST_DIR, "AGENTS.md");
		const instructions = "<!-- DEVKIT GUIDELINES START -->\nTeam guidance\n<!-- DEVKIT GUIDELINES END -->\n";
		await Bun.write(file, instructions);
		await addAgentInstructions(TEST_DIR);
		expect(await Bun.file(file).text()).toBe(instructions);
	});

	it("replaces stale generated CLI guideline blocks", async () => {
		const agentsPath = join(TEST_DIR, "AGENTS.md");
		await Bun.write(
			agentsPath,
			[
				"Existing header",
				"<!-- DEVKIT GUIDELINES START -->",
				"<!-- devkit-instructions-version: 0.0.1 -->",
				"Old generated DevKit guidance",
				"<!-- DEVKIT GUIDELINES END -->",
				"Existing footer",
				"",
			].join("\n"),
		);

		const results = await addAgentInstructions(TEST_DIR, undefined, ["AGENTS.md"]);
		const agents = await Bun.file(agentsPath).text();

		expect(results).toEqual([
			{
				action: "updated",
				fileName: "AGENTS.md",
				filePath: agentsPath,
			},
		]);
		expect(agents).toContain("Existing header");
		expect(agents).toContain("Existing footer");
		expect(agents).toContain(CLI_AGENT_NUDGE);
		expect(agents).not.toContain("Old generated DevKit guidance");
		expect((agents.match(/<!-- DEVKIT GUIDELINES START -->/g) || []).length).toBe(1);
	});

	it("keeps CRLF line endings when it replaces or appends the block", async () => {
		const agentsPath = join(TEST_DIR, "AGENTS.md");
		const claudePath = join(TEST_DIR, "CLAUDE.md");
		const crlf = (text: string) => text.replaceAll("\n", "\r\n");
		await Bun.write(
			agentsPath,
			crlf(
				"Header\n<!-- DEVKIT GUIDELINES START -->\n<!-- devkit-instructions-version: 0.0.1 -->\nOld\n<!-- DEVKIT GUIDELINES END -->\nFooter\n",
			),
		);
		await Bun.write(claudePath, crlf("# Claude\n"));

		await addAgentInstructions(TEST_DIR, undefined, ["AGENTS.md", "CLAUDE.md"]);

		expect(await Bun.file(agentsPath).text()).toBe(crlf(`Header\n${currentBlock}\nFooter\n`));
		expect(await Bun.file(claudePath).text()).toBe(crlf(`# Claude\n\n${currentBlock}\n`));
	});

	it("keeps each file's line endings when the bundled template has CRLF, as in a Windows build", async () => {
		await Bun.write(join(TEST_DIR, "AGENTS.md"), "# Agents\n");
		await Bun.write(join(TEST_DIR, "CLAUDE.md"), "# Claude\r\n");

		const script = join(import.meta.dir, "../fixtures/crlf-template-init.ts");
		const output = await $`${process.execPath} ${script}`.cwd(TEST_DIR).text();

		expect(JSON.parse(output)).toEqual([
			["updated", "updated"],
			["unchanged", "unchanged"],
		]);
		expect(await Bun.file(join(TEST_DIR, "AGENTS.md")).text()).toBe(`# Agents\n\n${currentBlock}\n`);
		expect(await Bun.file(join(TEST_DIR, "CLAUDE.md")).text()).toBe(
			`# Claude\n\n${currentBlock}\n`.replaceAll("\n", "\r\n"),
		);
	});

	it("preserves existing content and adds DevKit content only once", async () => {
		const existingContent = "# My Existing Claude Instructions\n\nThis is my custom content.\n";
		await Bun.write(join(TEST_DIR, "CLAUDE.md"), existingContent);

		await addAgentInstructions(TEST_DIR, undefined, ["CLAUDE.md"]);
		const firstRun = await Bun.file(join(TEST_DIR, "CLAUDE.md")).text();

		await addAgentInstructions(TEST_DIR, undefined, ["CLAUDE.md"]);
		const secondRun = await Bun.file(join(TEST_DIR, "CLAUDE.md")).text();

		expect(firstRun).toBe(secondRun);
		expect(firstRun).toContain(existingContent);
		expect((firstRun.match(/<!-- DEVKIT GUIDELINES START -->/g) || []).length).toBe(1);
		expect((firstRun.match(/<!-- DEVKIT GUIDELINES END -->/g) || []).length).toBe(1);
	});

	it("writes and refreshes the embedded instruction version inside the guidelines block", async () => {
		const versionMarker = `<!-- devkit-instructions-version: ${CLI_AGENT_NUDGE_VERSION} -->`;
		const agentsPath = join(TEST_DIR, "AGENTS.md");

		await addAgentInstructions(TEST_DIR);
		const initial = await Bun.file(agentsPath).text();
		expect(initial).toContain(versionMarker);
		expect(initial.indexOf(versionMarker)).toBeGreaterThan(initial.indexOf("<!-- DEVKIT GUIDELINES START -->"));
		expect(initial.indexOf(versionMarker)).toBeLessThan(initial.indexOf("<!-- DEVKIT GUIDELINES END -->"));

		await Bun.write(
			agentsPath,
			[
				"Existing header",
				"<!-- DEVKIT GUIDELINES START -->",
				"<!-- devkit-instructions-version: 0.0.1 -->",
				"Old generated DevKit guidance",
				"<!-- DEVKIT GUIDELINES END -->",
				"",
			].join("\n"),
		);

		await addAgentInstructions(TEST_DIR, undefined, ["AGENTS.md"]);
		const refreshed = await Bun.file(agentsPath).text();
		expect(refreshed).not.toContain("devkit-instructions-version: 0.0.1");
		expect(refreshed).toContain(versionMarker);
		expect(refreshed).toContain("Existing header");
	});
});
