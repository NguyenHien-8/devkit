import { afterEach, beforeEach, expect, it } from "bun:test";
import { link, mkdir, readdir, readFile, realpath, rename, rm, symlink, truncate, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { $ } from "bun";
import { ownerPath } from "../../shared/external-storage.ts";
import { Core } from "../../src/app/devkit.ts";
import { filename, historyLimit } from "../../src/features/code-quality/domain/history.ts";
import { analyzeHistory, coverageStore } from "../../src/features/code-quality/services/application.ts";
import { sha256 } from "../../src/features/code-quality/services/artifact.ts";
import { qualityQuery } from "../../src/features/code-quality/services/dashboard.ts";
import { importCoverage } from "../../src/features/code-quality/services/import-coverage.ts";
import { revisionDiff } from "../../src/features/code-quality/services/patch.ts";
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
async function commit() {
	await $`git add .`.cwd(source).quiet();
	await $`git -c user.name=Test -c user.email=test@example.org -c commit.gpgsign=false commit -qm step`
		.cwd(source)
		.quiet();
	return (await $`git rev-parse HEAD`.cwd(source).quiet()).text().trim();
}

async function publish(files: Record<string, number[]>, version = "1", extra = "") {
	const campaign = { ...(await importCoverage(core)), campaign: "history", expected: ["unit"] };
	const text = Object.entries(files)
		.map(
			([path, hits]) =>
				"SF:" +
				path +
				"\n" +
				hits.map((n, i) => "DA:" + (i + 1) + "," + n + "\n").join("") +
				"LF:" +
				hits.length +
				"\nLH:" +
				hits.filter(Boolean).length +
				"\n" +
				extra +
				"end_of_record\n",
		)
		.join("");
	await Bun.write(join(source, "coverage/native"), text);
	const sources = Object.fromEntries(
		await Promise.all(
			Object.keys(files).map(async (path) => [
				path,
				{ path, sha256: sha256(await Bun.file(join(source, path)).text()) },
			]),
		),
	);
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
						version,
						digest: sha256(text),
					},
					languages: ["typescript"],
					file: "coverage/native",
					sources,
				},
			],
		}),
	);
	return save();
}

it("finds a lost test behind an improving total and maps shifted units across edited and pure renames", async () => {
	const code = Array.from({ length: 8 }, (_, i) => "export const line" + i + " = " + i + ";\n");
	await Bun.write(join(source, "app.ts"), code.join(""));
	await Bun.write(join(source, "before name.ts"), "let other = 1;\n");
	await Bun.write(join(source, "deleted.ts"), "let removed = 2;\n");
	const baseRevision = await commit();
	const baseline = await publish({ "app.ts": [1, 0, 0, 0, 0, 0, 0, 0], "before name.ts": [1], "deleted.ts": [1] });
	await rename(join(source, "before name.ts"), join(source, "after name.ts"));
	await rename(join(source, "app.ts"), join(source, "renamed.ts"));
	await rm(join(source, "deleted.ts"));
	await Bun.write(
		join(source, "renamed.ts"),
		"const inserted=0;\n" + code.slice(0, -1).join("") + "const replaced=1;\n",
	);
	await Bun.write(join(source, "zero.ts"), "const zero=0;\n");
	const revision = await commit();
	const snapshot = await publish({ "renamed.ts": [0, 0, 1, 1, 1, 1, 1, 1, 1], "after name.ts": [1], "zero.ts": [0] });
	const result = await analyzeHistory(
		core,
		{ history: "compare", snapshot, baseline, revision, groupBy: "file", ownership: true },
		signal,
	);
	expect(result).toMatchObject({
		context: "unavailable",
		lineage: "ancestor",
		patch: { status: "measured", renamed: 2, deleted: 1, added: 1, found: 3, hit: 1 },
		totals: {
			state: "regression",
			baseline: { found: 10, hit: 3 },
			candidate: { found: 11, hit: 8 },
			lost: 1,
			recovered: 6,
			newlyUncovered: 2,
			removed: 2,
			denominatorChange: 1,
		},
	});
	expect(result.totals.percentagePoints).toBeCloseTo(800 / 11 - 30);
	expect(result.findings.map((f) => f.kind)).toEqual(["changed-uncovered", "changed-uncovered", "lost"]);
	expect(result.findings[2]).toMatchObject({
		path: "renamed.ts",
		previousPath: "app.ts",
		line: 2,
		baseline: true,
		candidate: false,
	});
	const patch = await analyzeHistory(core, { history: "patch", snapshot, baseRevision, path: "after name.ts" }, signal);
	expect(patch.patch).toMatchObject({ status: "non-executable", found: 0, renamed: 1 });
	expect(patch.totals.comparable.found).toBe(1);
});

it("keeps ancestors but leaves trend gaps across divergent revisions", async () => {
	const base = await save();
	const fork = (await $`git rev-parse HEAD`.cwd(source).quiet()).text().trim();
	await Bun.write(join(source, "side.txt"), "side");
	await commit();
	const side = await publish({ "app.ts": [0] });
	await $`git checkout -q -b other ${fork}`.cwd(source).quiet();
	await Bun.write(join(source, "other.txt"), "main");
	await commit();
	const snapshot = await publish({ "app.ts": [1] });
	const page = await qualityQuery(core, { snapshot }, signal);
	if (page.view !== "coverage") throw Error();
	const point = (id: string) => page.trend.find((p) => p.id === id);
	expect(point(base)?.percent).toBe(100);
	expect(point(side)).toMatchObject({ percent: null, reason: "divergent-history" });
	const earlier = await qualityQuery(core, { snapshot: base }, signal);
	if (earlier.view !== "coverage") throw Error();
	expect(earlier.trend.find((p) => p.id === side)?.percent).toBe(0);
	expect(earlier.trend.find((p) => p.id === snapshot)).toMatchObject({ percent: null, reason: "divergent-history" });
});

it("separates repeats, changed instrumentation, unavailable revisions and missing measurements", async () => {
	const baseline = await save();
	const repeat = await save();
	const newer = await publish({ "app.ts": [0] }, "2");
	const page = await qualityQuery(core, { snapshot: repeat }, signal);
	if (page.view !== "coverage") throw Error();
	expect(page.trend.find((p) => p.id === baseline)?.percent).toBe(100);
	expect(page.trend.find((p) => p.id === newer)).toMatchObject({ percent: null, reason: "provider" });
	const mismatch = await analyzeHistory(core, { history: "compare", snapshot: newer, baseline }, signal);
	expect(mismatch.totals).toMatchObject({ lost: 0, state: "incomparable" });
	const trend = await analyzeHistory(
		core,
		{ history: "trend", snapshot: repeat, scope: "unit", campaign: "history" },
		signal,
	);
	expect(trend.trend).toMatchObject([{ snapshot: baseline, lineage: "repeated", state: "unchanged" }]);
	expect(trend.patch?.status).toBe("empty");
	const missing = await analyzeHistory(
		core,
		{ history: "patch", snapshot: newer, baseRevision: "0".repeat(40) },
		signal,
	);
	expect(missing.reason).toBe("history-unavailable");
	expect(missing.patch).toBeUndefined();
	await expect(history.inspect(baseline, 1)).rejects.toThrow("budget");
	await expect(
		analyzeHistory(core, { history: "analyze", snapshot: "coverage:v1:" + "0".repeat(64) }, signal),
	).rejects.toThrow();
	await Bun.write(join(source, "unknown.ts"), "const unmeasured = 1;\n");
	await commit();
	const snapshot = await publish({ "app.ts": [1] });
	expect((await analyzeHistory(core, { history: "compare", snapshot, baseline }, signal)).patch).toMatchObject({
		status: "unresolved",
		percent: null,
	});
});

it("selects only a unique merge base and rejects checkout overrides and ambiguous duplicate renames", async () => {
	const baseline = await save();
	const parent = (await $`git rev-parse HEAD`.cwd(source).quiet()).text().trim();
	const tree = "HEAD^{tree}";
	const other = (
		await $`git -c user.name=Test -c user.email=test@example.org commit-tree ${tree} -p ${parent} -m other`
			.cwd(source)
			.quiet()
	)
		.text()
		.trim();
	await Bun.write(join(source, "new.ts"), "const n = 2;\n");
	const next = await commit();
	const snapshot = await publish({ "app.ts": [1], "new.ts": [0] });
	const query = { history: "patch", snapshot, baseRevision: other };
	const divergent = await analyzeHistory(core, query, signal);
	expect(divergent).toMatchObject({ reason: "divergent-history", patch: { status: "unresolved", percent: null } });
	expect(divergent.findings.some((f) => f.kind === "changed-uncovered")).toBe(false);
	const merged = await analyzeHistory(core, { ...query, mergeBase: true }, signal);
	expect(merged).toMatchObject({
		baseline: { snapshot: baseline },
		patch: { base: parent, status: "measured", found: 1, hit: 0 },
	});
	const override = process.env.GIT_DIR;
	try {
		process.env.GIT_DIR = join(source, ".git");
		await expect(revisionDiff(source, parent, next, signal)).rejects.toThrow("overrides");
	} finally {
		if (override === undefined) delete process.env.GIT_DIR;
		else process.env.GIT_DIR = override;
	}
	await rename(join(source, "new.ts"), join(source, "duplicate.ts"));
	await Bun.write(join(source, "second copy.ts"), "const n = 2;\n");
	await Bun.write(join(source, "binary.bin"), new Uint8Array([0, 2, 1]));
	const diff = await revisionDiff(source, next, await commit(), signal);
	expect(diff.changes.get("binary.bin")?.binary).toBe(true);
	expect(diff.changes.get("duplicate.ts")?.ambiguous).toBe(true);
	expect(diff.changes.get("second copy.ts")?.ambiguous).toBe(true);
});
it("preserves private function and branch identities across an inserted comment", async () => {
	const units = (line: number, n: number) =>
		`FN:${line},sensitiveLabel\nFNDA:${n},sensitiveLabel\nFNF:1\nFNH:${n}\nBRDA:${line},0,0,${n}\nBRF:1\nBRH:${n}\n`;
	const baseline = await publish({ "app.ts": [1] }, "1", units(1, 1));
	expect(JSON.stringify((await history.inspect(baseline)).payload)).not.toContain("sensitiveLabel");
	await Bun.write(join(source, "app.ts"), "// shift\nexport const sentinel = 42;\n");
	await commit();
	const snapshot = await publish({ "app.ts": [0, 0] }, "1", units(2, 0));
	for (const metric of ["branches", "functions"]) {
		const result = await analyzeHistory(core, { history: "compare", snapshot, metric }, signal);
		expect(result).toMatchObject({
			selection: "latest-compatible-ancestor",
			baseline: { snapshot: baseline },
			totals: { lost: 1, removed: 0 },
			patch: { status: "non-executable", found: 0 },
		});
		expect(result.findings[0]).toMatchObject({ kind: "lost", line: 2 });
	}
});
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
	await expect(
		analyzeHistory(new Core(ownerPath(workspace, group)), { history: "analyze", snapshot: id }, signal),
	).rejects.toThrow();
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
	await expect(analyzeHistory(core, { history: "compare", snapshot: id }, signal)).rejects.toThrow();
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
