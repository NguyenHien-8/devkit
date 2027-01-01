import {
	type Charge,
	checkTotal,
	decimal,
	type Emit,
	type Event,
	integer,
	put,
	requireValue,
	string,
	total,
	type Units,
} from "./model.ts";
import { xml } from "./xml.ts";
export function cobertura(text: string, add: Emit, charge: Charge) {
	const parents = {
		coverage: [""],
		sources: ["coverage"],
		source: ["sources"],
		packages: ["coverage"],
		package: ["packages"],
		classes: ["package"],
		class: ["classes"],
		methods: ["class"],
		method: ["methods"],
		lines: ["class", "method"],
		line: ["lines"],
		conditions: ["line"],
		condition: ["conditions"],
	};
	let root: Record<string, string> = {};
	let file: Units | undefined;
	let origin = "";
	let sourceSeen = false;
	let started = false;
	let hasLines = false;
	let line: Event | undefined;
	let n = 0;
	let h = 0;
	let found = 0;
	let hit = 0;

	const ids = new Set<string>();
	xml(
		text,
		"coverage",
		parents,
		(name, a, stack) => {
			if (name === "coverage") root = a;
			if (name === "source") {
				requireValue(!sourceSeen && !started, "Ambiguous source root.");
				sourceSeen = true;
			}
			if (name === "class") {
				started = true;
				let path = string(a.filename);
				charge(origin.length);
				const prefix = origin.trim();
				if (prefix && prefix !== ".") {
					requireValue(!/^(?:[\\/]|[a-z]:)/i.test(path));
					path = prefix.replace(/[\\/]+$/, "") + "/" + path;
				}
				file = { path, lines: new Map(), events: [] };
				hasLines = false;
			}
			if (name === "lines" && stack.at(-1) === "class") {
				requireValue(!hasLines);
				hasLines = true;
			}
			if (name === "line") {
				line = undefined;
				ids.clear();
				const nr = decimal(a.number, true);
				const hits = decimal(a.hits);
				requireValue(!a.branch || ["true", "false"].includes(a.branch));
				const match = /^(\d+(?:\.\d+)?)% \((\d+)\/(\d+)\)$/.exec(a["condition-coverage"] ?? "");
				if (a.branch === "true") requireValue(match && Number(match[1]) <= 100, "Incomplete condition coverage.");
				else requireValue(a["condition-coverage"] === undefined);
				if (stack.at(-2) === "class" && file) {
					put(file.lines, nr, hits);
					n++;
					if (hits) h++;
					if (match) {
						const b = total(decimal(match[3]), decimal(match[2]));
						requireValue(b.found && Math.abs(Number(match[1]) - (100 * b.hit) / b.found) < 1);
						line = { kind: "lines", start: { line: nr }, totals: { branches: b }, missed: a["missing-branches"] };
						file.events?.push(line);
						const before = file.totals?.branches;
						file.totals = {
							branches: total(integer((before?.found ?? 0) + b.found), integer((before?.hit ?? 0) + b.hit)),
						};
						found = integer(found + b.found);
						hit = integer(hit + b.hit);
					}
				}
			}
			if (name === "condition" && stack.includes("method") === false) {
				const id = string(a.number);
				const p = /^(\d+(?:\.\d+)?)%$/.exec(a.coverage ?? "");
				requireValue(line && p && !ids.has(id) && Number(p[1]) <= 100);
				ids.add(id);
				file?.events?.push({ kind: "conditions", id, start: line.start, type: string(a.type), percent: Number(p[1]) });
			}
		},
		(name) => {
			if (name === "class" && file) {
				requireValue(hasLines);
				add(file);
				file = undefined;
			}
		},
		(v) => {
			origin += v;
			requireValue(origin.length <= 4096);
		},
	);
	checkTotal(total(decimal(root["lines-valid"]), decimal(root["lines-covered"])), n, h);
	if (root["branches-valid"] !== undefined || root["branches-covered"] !== undefined)
		checkTotal(total(decimal(root["branches-valid"]), decimal(root["branches-covered"])), found, hit);
}
