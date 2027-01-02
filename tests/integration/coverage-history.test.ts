import { afterEach, beforeEach, expect, it } from "bun:test";
import { link, mkdir, readdir, readFile, realpath, rename, rm, symlink, truncate, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { $ } from "bun";
import { ownerPath } from "../../shared/external-storage.ts";
import { Core } from "../../src/app/devkit.ts";
import { filename, historyLimit } from "../../src/features/code-quality/domain/history.ts";
import { coverageStore } from "../../src/features/code-quality/services/application.ts";
import { sha256 } from "../../src/features/code-quality/services/artifact.ts";
import { importCoverage } from "../../src/features/code-quality/services/import-coverage.ts";
import {
	changeRegistration,
	createExternal,
	createGroup,
	renameScope,
} from "../../src/features/workspaces/services/external.ts";
import { createTestDirOutsideRepository, safeCleanup } from "../support/test-utils.ts";

let base: string;
let workspace: string;
let source: string;
let core: Core;
let history: Awaited<ReturnType<typeof coverageStore>>;
const raw = "SF:app.ts\nDA:1,2\nLF:1\nLH:1\nend_of_record\n";
const signal = new AbortController().signal;
const file = "coverage/manifest.json";
const oldHome = process.env.XDG_STATE_HOME;
beforeEach(async () => {
	base = await realpath(await createTestDirOutsideRepository("coverage-history"));
	process.env.XDG_STATE_HOME = join(base, "state");
	workspace = join(base, "workspace");
	source = join(base, "source");
	await Bun.write(join(source, ".gitignore"), "coverage/\n");
	await Bun.write(join(source, "app.ts"), "export const sentinel = 42;\n");
	await $`git init -q`.cwd(source).quiet();
	await $`git add .`.cwd(source).quiet();
	await $`git -c user.name=Test -c user.email=test@example.org -c commit.gpgsign=false commit -qm initial`
		.cwd(source)
		.quiet();
	await createExternal(workspace, "Products", [{ source, id: "repo" }]);
	core = new Core(ownerPath(workspace, "repo"));
	history = await coverageStore(core);
	const campaign = { ...(await importCoverage(core)), campaign: "history", expected: ["unit"] };
	await Bun.write(join(source, "coverage/native"), raw);
	await Bun.write(
		join(source, file),
		JSON.stringify({
			...campaign,
			reports: [
				{
					origin: {
						...campaign,
						scope: "unit",
						platform: "host",
						provider: "test",
						packageRoot: ".",
						version: "1",
						digest: sha256(raw),
					},
					languages: ["typescript"],
					file: "coverage/native",
					sources: { "app.ts": { path: "app.ts", sha256: sha256(await Bun.file(join(source, "app.ts")).text()) } },
				},
			],
		}),
	);
});
afterEach(async () => {
	if (oldHome === undefined) delete process.env.XDG_STATE_HOME;
	else process.env.XDG_STATE_HOME = oldHome;
	await safeCleanup(base);
});
async function save() {
	const result = await importCoverage(core, file, undefined, signal);
	if (!("snapshot" in result) || !result.snapshot) throw Error("Missing snapshot");
	return result.snapshot;
}
it("publishes distinct observations concurrently and retains shared bytes until the last reference", async () => {
	expect((await history.list()).total).toBe(0);
	expect(await Bun.file(join(history.folder, "index.json")).exists()).toBe(false);
	const [a, b] = await Promise.all([save(), save()]);
	expect(a).not.toBe(b);
	const usage = await history.usage();
	expect(usage.objects).toBe(2);
	expect(usage.deduplicated).toBe(usage.stored);
	expect((await history.list({ campaign: "history", provider: "test", scope: "unit", limit: 1 })).results).toHaveLength(
		1,
	);
	await history.setPin(a, true);
	const plan = await history.cleanup({ maxCount: 1 });
	expect(plan.remove).toEqual([b]);
	expect(plan.artifacts).toEqual([]);
	expect((await history.list()).total).toBe(2);
	await history.cleanup({ maxCount: 1 }, true);
	expect((await history.cleanup({ maxCount: 1 }, true)).reclaimableBytes).toBe(0);
	expect(await history.exportReport(a, "unit")).toBe(raw);
	await history.setPin(a, false);
	await history.cleanup({ maxDays: 0 }, true);
	expect((await history.usage()).bytes).toBe(0);
});
it("retrieves only the active stable owner after a membership move, detach, relocation and revision change", async () => {
	const id = await save();
	const group = await createGroup(workspace, "project", "Project", ["repo"]);
	await renameScope(workspace, group, "Renamed");
	await expect(history.inspect(id)).rejects.toThrow();
	const read = async () => coverageStore(new Core(ownerPath(workspace, "repo")));
	const moved = await read();
	expect(moved.owner).toBe(history.owner);
	const other = await coverageStore(new Core(ownerPath(workspace, group)));
	await expect(other.inspect(id)).rejects.toThrow();
	await changeRegistration(workspace, "repo", "detach");
	await expect(moved.inspect(id)).rejects.toThrow();
	await changeRegistration(workspace, "repo", "restore");
	const checkout = join(base, "new");
	await rename(source, checkout);
	await changeRegistration(workspace, "repo", "relocate", checkout);
	await Bun.write(join(checkout, "app.ts"), "new contents\n");
	await $`git -c user.name=Test -c user.email=test@example.org -c commit.gpgsign=false commit -qam next`
		.cwd(checkout)
		.quiet();
	const current = await read();
	const saved = await current.inspect(id);
	expect(saved.manifest).toMatchObject({ trust: "imported", reusable: false, owner: history.owner });
	expect(JSON.stringify(saved)).not.toContain("sentinel");
	expect(await current.exportReport(id, "unit")).toBe(raw);
});
it("rebuilds indexes without checkout replay and fails closed on corruption, missing data and unsafe names", async () => {
	const id = await save();
	const index = join(history.folder, "index.json");
	await rm(index);
	expect((await history.list()).indexed).toBe(false);
	expect(await Bun.file(index).exists()).toBe(false);
	await writeFile(index, "broken");
	expect((await history.verify()).indexed).toBe(false);
	await history.verify(true);
	expect((await history.list()).indexed).toBe(true);
	await expect(history.inspect(id + "/../x")).rejects.toThrow();
	const report = join(history.folder, sha256(raw) + ".blob");
	const pending = join(history.folder, ".pending-" + crypto.randomUUID());
	await link(report, pending);
	await expect(history.verify()).rejects.toThrow();
	expect((await history.verify(true)).verified).toBe(true);
	expect(await Bun.file(pending).exists()).toBe(false);
	await writeFile(report, raw.replace("2", "3"));
	await expect(history.cleanup({ maxDays: 0 }, true)).rejects.toThrow();
	await expect(history.inspect(id)).rejects.toThrow();
	await rm(report);
	await expect(history.verify()).rejects.toThrow();
	await writeFile(report, raw);
	const manifest = join(history.folder, filename(id) + ".json");
	const record = JSON.parse(await readFile(manifest, "utf8"));
	await writeFile(manifest, JSON.stringify({ ...record, schemaVersion: 42 }));
	await expect(history.inspect(id)).rejects.toThrow();
	await expect(history.verify(true)).rejects.toThrow();
});
it("rejects cancellation and links, and previews interrupted artifacts without changing valid snapshots", async () => {
	await expect(importCoverage(core, file, undefined, AbortSignal.abort())).rejects.toThrow();
	expect((await history.list()).total).toBe(0);
	const id = await save();
	const orphan = sha256("orphan") + ".blob";
	const exhausted = join(history.folder, orphan);
	await writeFile(exhausted, "");
	await truncate(exhausted, historyLimit);
	await expect(save()).rejects.toThrow("full");
	expect((await history.list()).total).toBe(1);
	expect(await history.exportReport(id, "unit")).toBe(raw);
	await writeFile(join(history.folder, orphan), "orphan");
	expect((await history.verify()).orphans).toEqual([orphan]);
	expect((await history.cleanup({})).reclaimableBytes).toBe(6);
	await history.cleanup({}, true);
	expect((await history.verify()).orphans).toEqual([]);
	const bad = join(history.folder, sha256("link") + ".blob");
	await link(join(source, "app.ts"), bad);
	await expect(history.cleanup({}, true)).rejects.toThrow();
	await rm(bad);
	const outside = join(base, "outside");
	await mkdir(outside);
	await rename(history.folder, history.folder + "-moved");
	await symlink(outside, history.folder, process.platform === "win32" ? "junction" : "dir");
	await expect(history.inspect(id)).rejects.toThrow();
	expect(await readdir(outside)).toEqual([]);
});
