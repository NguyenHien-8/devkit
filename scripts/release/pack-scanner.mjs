// Pack a previously built first-party scanner. No installs, lifecycle scripts or publication.
import { execFileSync } from "node:child_process";
import {
	copyFileSync,
	cpSync,
	existsSync,
	lstatSync,
	mkdirSync,
	mkdtempSync,
	readFileSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { basename, join, resolve } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { packageAssets } from "../../engines/groma/src/features/scanning/runtime/modules/package-assets.ts";
import distribution from "./distribution.cjs";

const [id, output, dist] = process.argv.slice(2);
if (!/^[a-z0-9]+$/.test(id) || !output) throw new Error("Expected scanner ID and a new output directory");
const revision = execFileSync("git", ["rev-parse", "HEAD"], { encoding: "utf8" }).trim();
const plugins = "engines/groma/plugins";
const source = join(dist ?? join(plugins, "dist"), id);
const manifest = (dir) => JSON.parse(readFileSync(join(dir, "package.json"), "utf8"));
const original = manifest(join(plugins, "scanners", id));
const destination = resolve(output);
if (existsSync(destination)) throw new Error("Use a new output directory");
const temp = mkdtempSync(join(tmpdir(), "devkit-package-"));
const packed = join(temp, "archives");
mkdirSync(packed);

async function pack(dir, name, assets, runtime) {
	const value = manifest(dir);
	if (
		!/^[0-9]+\.[0-9]+\.[0-9]+(?:-[a-zA-Z0-9.-]+)?$/.test(value.version) ||
		value.name !== name ||
		value.private ||
		value.version !== original.version ||
		value.license !== original.license ||
		!assets ||
		!Object.keys(assets).length
	)
		throw new Error("Unexpected package or missing asset inventory");
	const stage = join(temp, basename(name));
	cpSync(dir, stage, {
		recursive: true,
		filter: (file) => {
			if (basename(file) === "node_modules") return false;
			if (lstatSync(file).isSymbolicLink()) throw new Error("Unexpected package link");
			return true;
		},
	});
	const actual = await packageAssets(stage);
	if (name === original.name) {
		delete actual["package.json"];
		const entry = value.groma.scanner.entry;
		if (typeof entry !== "string" || !entry.startsWith("./") || !Object.hasOwn(actual, entry.slice(2)))
			throw new Error("Missing scanner entry");
	} else if (!Object.keys(actual).some((file) => file.startsWith("worker/"))) throw new Error("Missing runtime worker");
	if (!isDeepStrictEqual({ ...actual }, assets))
		throw new Error("Scanner package contents differ from the build inventory");
	distribution.distribute("stage", stage, revision);
	const terms = join(stage, "LICENSE");
	if (!existsSync(terms)) copyFileSync("LICENSE", terms);
	else if (!readFileSync(terms).equals(readFileSync("LICENSE"))) throw new Error("Conflicting package terms");
	if (value.files) value.files = [...new Set([...value.files, distribution.filename, "LICENSE"])];
	if (runtime) value.devkitRuntime = runtime;
	writeFileSync(join(stage, "package.json"), `${JSON.stringify(value, null, 2)}\n`);
	const archive = join(packed, `${basename(name)}-${value.version}.tgz`);
	execFileSync("bun", ["pm", "pack", "--ignore-scripts", "--filename", archive], { cwd: stage });
	const extracted = join(temp, `unpacked-${basename(name)}`);
	mkdirSync(extracted);
	execFileSync("tar", ["-xf", archive, "-C", extracted]);
	const result = join(extracted, "package");
	distribution.distribute("verify", result, revision);
	if (
		!readFileSync(join(result, "LICENSE")).equals(readFileSync("LICENSE")) ||
		manifest(result).license !== original.license
	)
		throw new Error("Invalid product terms");
	const extractedAssets = await packageAssets(result);
	const expected = { ...assets };
	const payload = { ...extractedAssets };
	for (const key of ["package.json", "LICENSE", distribution.filename]) {
		delete expected[key];
		delete payload[key];
	}
	if (!isDeepStrictEqual(manifest(result), value) || !isDeepStrictEqual(payload, expected))
		throw new Error("Packed scanner differs from staged files");
	return { ...extractedAssets };
}
try {
	const scanner = manifest(source);
	if (scanner.groma?.scanner?.id !== id || original.name !== `@groma/scanner-${id}`)
		throw new Error("Wrong scanner identity");
	let runtime;
	if (id === "csharp") {
		const name = `${original.name}-${process.platform}-${process.arch}`;
		if (scanner.optionalDependencies?.[name] !== original.version) throw new Error("Wrong optional runtime identity");
		runtime = await pack(join(source, "node_modules", name), name, scanner.devkitRuntime);
	}
	await pack(source, original.name, scanner.devkitAssets, runtime);
	cpSync(packed, destination, { recursive: true, errorOnExist: true, force: false });
} finally {
	rmSync(temp, { recursive: true, force: true });
}
