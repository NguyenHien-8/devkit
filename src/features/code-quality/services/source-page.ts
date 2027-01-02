import { lstat } from "node:fs/promises";
import { dirname, relative, resolve } from "node:path";
import type { Core } from "../../../app/devkit.ts";
import { metricFiles } from "../domain/analytics.ts";
import { compareFiles } from "../domain/comparison.ts";
import { originalLine } from "../domain/correspondence.ts";
import type { resolveHistory } from "./analyze-history.ts";
import { artifact, sha256 } from "./artifact.ts";
import { git } from "./patch.ts";
import { assertOwner } from "./project.ts";
import { sensitive } from "./snapshots.ts";

const max = 1024 * 1024;
export async function sourcePage(
	core: Core,
	root: string,
	h: Awaited<ReturnType<typeof resolveHistory>>,
	requested: string,
	start: number,
	limit: number,
	base: boolean,
	signal: AbortSignal,
) {
	const obs = base ? h.prior : h.current;
	const change = h.diff?.changes.get(requested);
	const path = base ? (change?.from ?? requested) : requested;
	const item = obs?.report.units.find((u) => u.path === path);
	if (
		!obs ||
		!item?.content ||
		!start ||
		path.split("/").some((s) => s.startsWith(".") || s === "node_modules") ||
		!/\.[a-z\d+#]+$/i.test(path) ||
		/\.(?:pem|key|pfx|env|crt|json|lock|ini|config|yml|yaml)$/i.test(path)
	)
		return;
	const file = resolve(root, path);
	// A denied working-tree read must never become a history lookup. A
	// removed historical path can still be served under its surviving owner.
	try {
		await assertOwner(root, dirname(file));
		const info = await lstat(file);
		if (!info.isFile() || info.nlink !== 1) return;
	} catch (error) {
		if ((error as NodeJS.ErrnoException).code !== "ENOENT") return;
	}
	let text: string | undefined;
	try {
		const { filePath } = await core.fs.resolveProjectFile(path);
		if (relative(resolve(root, path), filePath)) return;

		const local = await artifact(filePath, max, undefined, signal);
		if (sha256(local) === item.content) text = local;
	} catch {
		signal.throwIfAborted();
	}
	if (!text) {
		try {
			const ref = obs.report.campaign.revision + ":./" + path;
			const size = Number(await git(root, ["cat-file", "-s", ref], signal));
			if (!Number.isSafeInteger(size) || size > max) return;
			const saved = await git(root, ["cat-file", "blob", ref], signal);
			if (sha256(saved) !== item.content) return;
			text = saved;
		} catch {
			signal.throwIfAborted();
			return;
		}
	}
	if (text.includes("\0") || /-----BEGIN [^\n]*PRIVATE KEY/.test(text)) return;
	const lines = text.split(/\r?\n/);
	const hits = new Map(item.lines);
	const branches = new Map<number, { hit: number; found: number }>();
	for (const p of metricFiles(obs, "branches").get(path)?.points ?? []) {
		if (!p.line || p.unknown) continue;
		const b = branches.get(p.line) ?? { hit: 0, found: 0 };
		b.found++;
		if (p.hit) b.hit++;
		branches.set(p.line, b);
	}
	const paired = new Map<number, number>();
	if (!base && h.prior && !h.reason) {
		compareFiles(metricFiles(obs, "lines"), metricFiles(h.prior, "lines"), h.diff, h.reason, {
			level: "file",
			path,
			offset: 0,
			limit: 1,
			matched: (p, old) => {
				if (p.line && old.line) paired.set(p.line, old.line);
			},
		});
	}
	const old = new Map(h.prior?.report.units.find((u) => u.path === (change?.from ?? path))?.lines);
	const gaps: number[] = [];
	const losses: number[] = [];
	const rows = [];
	for (let i = 1; i <= lines.length; i++) {
		const count = hits.get(i);
		const prev = paired.get(i);
		const before = prev ? old.get(prev) : undefined;
		const lost = !!before && count !== undefined && !count;
		if (lost) losses.push(i);
		if (count !== undefined && !count) gaps.push(i);
		if (i >= start && i < start + limit) {
			const b = branches.get(i);
			const line = lines[i - 1] ?? "";
			rows.push({
				line: i,
				text: sensitive.test(line) ? "[redacted]" : line.slice(0, 1000),
				truncated: line.length > 1000,
				hits: typeof count === "boolean" ? String(count) : count,
				before: typeof before === "boolean" ? String(before) : before,
				lost,
				added: !base && !!change && originalLine(change, i) === null,
				branches: b,
				state: count === undefined ? "unmeasured" : !count ? "missed" : b && b.hit < b.found ? "partial" : "covered",
			});
		}
	}
	return {
		path,
		base,
		revision: obs.report.campaign.revision,
		rows,
		total: lines.length,
		previous: gaps.findLast((i) => i < start),
		next: gaps.find((i) => i > start),
		loss: losses.find((i) => i > start) ?? losses[0],
		missed: gaps.length,
		lost: losses.length,
	};
}
