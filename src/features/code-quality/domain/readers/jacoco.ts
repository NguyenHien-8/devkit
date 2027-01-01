import {
	type Charge,
	checkTotal,
	decimal,
	type Emit,
	type Event,
	integer,
	type Metric,
	put,
	requireValue,
	string,
	total,
	type Units,
} from "./model.ts";
import { xml } from "./xml.ts";

const metrics = new Map<string, Metric>([
	["LINE", "lines"],
	["BRANCH", "branches"],
	["INSTRUCTION", "instructions"],
	["CLASS", "classes"],
	["COMPLEXITY", "complexity"],
	["METHOD", "methods"],
]);
type Totals = NonNullable<Units["totals"]>;
function counter(m: string | undefined, c: string | undefined) {
	const hit = decimal(c);
	return total(decimal(m) + hit, hit);
}
function combine(parent: Totals, child: Totals) {
	for (const metric of metrics.values()) {
		const t = child[metric];
		if (!t) continue;
		const prev = parent[metric];
		parent[metric] = total(integer((prev?.found ?? 0) + t.found), integer((prev?.hit ?? 0) + t.hit));
	}
}
function reconcile(expected: Totals, actual: Totals, keys: Iterable<Metric> = metrics.values()) {
	for (const metric of keys) {
		const a = actual[metric];
		const t = expected[metric];
		if (t || a?.found) {
			requireValue(t, "Missing JaCoCo counter.");
			checkTotal(t, a?.found ?? 0, a?.hit ?? 0);
		}
	}
}
export function jacoco(text: string, add: Emit, charge: Charge) {
	let prefix = "";
	let cls = "";
	const classes = new Set<string>();
	const classByFile = new Map<string, Totals>();

	let path = "";
	let method: Event | undefined;
	let file: Units | undefined;
	let byLine: Totals = {};
	const files = new Map<string, Units>();
	const methods = new Map<string, Event[]>();
	const seen = new Set<string>();
	const root: Totals = {};
	let pkg: Totals = {};
	let sourceSum: Totals = {};
	const overall: Totals = {};
	let classTotals: Totals = {};
	let methodSum: Totals = {};
	xml(
		text,
		"report",
		{
			report: [""],
			sessioninfo: ["report"],
			package: ["report"],
			class: ["package"],
			method: ["class"],
			sourcefile: ["package"],
			line: ["sourcefile"],
			counter: ["method", "class", "sourcefile", "package", "report"],
		},
		(name, a, stack) => {
			switch (name) {
				case "package":
					prefix = a.name ? string(a.name) + "/" : "";
					pkg = {};
					sourceSum = {};
					break;
				case "class":
					cls = string(a.name);
					requireValue(!classes.has(cls), "Duplicate JaCoCo class.");
					classes.add(cls);
					charge(prefix.length);
					path = prefix + string(a.sourcefilename);
					classTotals = {};
					methodSum = {};
					break;
				case "method": {
					charge(cls.length);
					const id = JSON.stringify([cls, string(a.name), string(a.desc)]);
					requireValue(!seen.has(id), "Duplicate JaCoCo method.");
					seen.add(id);
					method = { kind: "methods", id, totals: {}, start: a.line ? { line: decimal(a.line, true) } : undefined };
					break;
				}
				case "sourcefile":
					charge(prefix.length);
					file = {
						path: prefix + string(a.name),
						lines: new Map(),
						lineSemantics: "instruction-presence",
						events: [],
						totals: {},
					};
					byLine = {};
					break;
				case "line": {
					requireValue(file);
					const nr = decimal(a.nr, true);
					const instructions = counter(a.mi, a.ci);
					const branches = counter(a.mb, a.cb);
					requireValue(instructions.found > 0);
					put(file.lines, nr, instructions.hit > 0);
					file.events?.push({ kind: "lines", start: { line: nr }, totals: { instructions, branches } });
					combine(byLine, { instructions, branches, lines: total(1, instructions.hit ? 1 : 0) });
					break;
				}
				case "counter": {
					const parent = stack.at(-1);
					const dest =
						parent === "method"
							? method?.totals
							: parent === "class"
								? classTotals
								: parent === "sourcefile"
									? file?.totals
									: parent === "package"
										? pkg
										: root;
					const key = metrics.get(a.type ?? "");
					requireValue(dest && key && !dest[key], "Invalid JaCoCo counter.");
					dest[key] = counter(a.missed, a.covered);
					break;
				}
			}
		},
		(name) => {
			if (name === "method" && method?.totals) {
				const t = method.totals.methods;
				requireValue(t?.found === 1);
				method.covered = !!t.hit;
				const list = methods.get(path) ?? [];
				list.push(method);
				methods.set(path, list);
				combine(methodSum, method.totals);
				method = undefined;
			}
			if (name === "class") {
				reconcile(classTotals, methodSum, ["instructions", "branches", "methods", "complexity"]);
				const totals = classByFile.get(path) ?? {};
				combine(totals, classTotals);
				classByFile.set(path, totals);
			}
			if (name === "sourcefile" && file?.totals) {
				reconcile(file.totals, byLine, ["lines", "branches", "instructions"]);
				combine(sourceSum, file.totals);
				put(files, file.path, file);
				file = undefined;
			}
			if (name === "package") {
				reconcile(pkg, sourceSum);
				combine(overall, pkg);
			}
		},
	);
	reconcile(root, overall);
	for (const [name, list] of methods) {
		const f = files.get(name);
		requireValue(f, "Orphan JaCoCo methods.");
		for (const e of list) f.events?.push(e);
	}
	for (const f of files.values()) {
		if (f.totals)
			reconcile(f.totals, classByFile.get(f.path) ?? {}, [
				"instructions",
				"branches",
				"methods",
				"classes",
				"complexity",
			]);
		const t = f.totals?.methods;
		if (t) {
			const list = methods.get(f.path) ?? [];
			checkTotal(t, list.length, list.filter((m) => m.covered).length);
		}
		add(f);
	}
}
