import { existsSync } from "node:fs";
import { realpath } from "node:fs/promises";
import { homedir } from "node:os";
import { dirname, isAbsolute, join, relative, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { isWithin } from "../../../shared/path-within.ts";
import type { NativeStep, Project } from "../domain/provider.ts";
import { scopedFile } from "../services/project.ts";
import { binary, counts, fileArg, input, native, output, present } from "./native.ts";

export const swift = native(
	"swiftpm",
	"swift",
	["swift"],
	"Swift 5–6, dependency-free SwiftPM package, XCTest and matching LLVM tools",
	[5, 6],
	(p) => present(p, "Package.swift"),
	async (p, q, c) => {
		if (q.file || !present(p, "Package.swift") || /\.package\s*\(/.test(await input(p, "Package.swift"))) return;
		const bin = await binary(p, "swift");
		if (!bin) return;
		const args = [
			"test",
			"--disable-automatic-resolution",
			"--skip-update",
			"--scratch-path",
			output + "/scratch",
			...(c ? ["--enable-code-coverage"] : []),
		];
		return {
			bin,
			native: {
				steps: [{ phase: "test", bin, args }],
				inputs: ["Package.swift", "Package.resolved"],
				report: { format: "llvm", summaryMetric: "lines", file: "coverage.json", swift: true },
			},
		};
	},
	({ stdout, stderr }) => {
		const result = [...(stdout + "\n" + stderr).matchAll(/Executed (\d+) tests?, with (\d+) failures?/g)].at(-1);
		return counts(Number(result?.[1]) - Number(result?.[2]), Number(result?.[2]));
	},
);

async function dartPackage(p: Project, name: string, script: string) {
	const config = ".dart_tool/package_config.json";
	const packages = JSON.parse(await input(p, config)).packages;
	const entries = packages.filter((v: { name: string }) => v.name === name);
	if (entries.length !== 1) return;
	const path = fileURLToPath(new URL(entries[0].rootUri, pathToFileURL(join(p.root, config))));
	const cache =
		process.env.PUB_CACHE ??
		(process.platform === "win32"
			? join(process.env.LOCALAPPDATA ?? homedir(), "Pub", "Cache")
			: join(homedir(), ".pub-cache"));
	const entry = resolve(path, "bin", script + ".dart");
	if (isWithin(p.root, entry)) return scopedFile(p, entry);
	if (!isAbsolute(cache) || !isWithin(cache, entry) || !existsSync(entry)) return;
	if (relative(cache, await realpath(cache)) || relative(entry, await realpath(entry)))
		throw Error("Aliased Dart tool.");
	return entry;
}
export function dart(flutter: boolean) {
	return native(
		flutter ? "flutter" : "dart",
		flutter ? "flutter" : "dart",
		["dart"],
		"Dart 3 and resolved package_config.json with " +
			(flutter ? "cached Flutter SDK and flutter_test" : "test and coverage packages"),
		[3, 3],
		(p) => present(p, "pubspec.yaml"),
		async (p, q, c) => {
			if (!present(p, "pubspec.yaml") || !present(p, ".dart_tool/package_config.json")) return;
			if (flutter !== /^\s*flutter_test:/m.test(await input(p, "pubspec.yaml"))) return;
			const sdk = process.env.FLUTTER_ROOT;
			const launcher = flutter && !sdk ? await binary(p, "flutter") : undefined;
			const base = sdk ?? (launcher ? dirname(dirname(launcher)) : "");
			if (flutter && (!isAbsolute(base) || !existsSync(base) || relative(base, await realpath(base)))) return;
			const bin = flutter
				? join(base, "bin/cache/dart-sdk/bin", process.platform === "win32" ? "dart.exe" : "dart")
				: await binary(p, "dart");
			const entry = flutter ? join(base, "bin/cache/flutter_tools.snapshot") : await dartPackage(p, "test", "test");
			if (!bin || !entry || !existsSync(bin) || !existsSync(entry)) return;
			if (flutter && (relative(entry, await realpath(entry)) || relative(bin, await realpath(bin)))) return;
			const file = output + "/lcov.info";
			const config = ".dart_tool/package_config.json";
			const run = ["--packages=" + config];
			const args = flutter
				? [entry, "--no-version-check", "test", "--no-pub", ...(c ? ["--coverage", "--coverage-path=" + file] : [])]
				: [...run, entry, ...(c ? ["--coverage=" + output + "/raw"] : [])];
			const steps: NativeStep[] = [
				{ phase: "test", bin, args: [...args, "--reporter=json", ...(await fileArg(p, q.file))] },
			];
			const assets = [entry];
			if (c && !flutter) {
				const exporter = await dartPackage(p, "coverage", "format_coverage");
				if (!exporter) return;
				assets.push(exporter);
				steps.push({
					phase: "export",
					bin,
					args: [...run, exporter, "--packages=" + config, "--lcov", "-i", output + "/raw", "-o", file],
				});
			}
			return {
				bin,
				native: {
					steps,
					assets,
					inputs: [config, "pubspec.yaml", "pubspec.lock", "dart_test.yaml"],
					env: {
						CI: "true",
						FLUTTER_SUPPRESS_ANALYTICS: "true",
						DART_SUPPRESS_ANALYTICS: "true",
						...(flutter ? { FLUTTER_ROOT: base } : {}),
					},
					report: { format: "lcov", file: "lcov.info" },
				},
			};
		},
		({ stdout }) => {
			const events = stdout
				.trim()
				.split(/\r?\n/)
				.map((s) => JSON.parse(s));
			if (events.at(-1)?.type !== "done" || events.at(-1)?.success !== true) throw Error("Missing Dart completion.");
			const tests = events.filter((e) => e.type === "testDone" && !e.hidden);
			const skipped = tests.filter((t) => t.skipped).length;
			const passed = tests.filter((t) => !t.skipped && t.result === "success").length;
			return counts(passed, tests.length - passed - skipped, skipped);
		},
	);
}
export const php = native(
	"phpunit",
	"php",
	["php"],
	"PHP 8, local PHPUnit 10–13 and Xdebug or PCOV",
	[8, 8],
	(p) => present(p, "vendor/bin/phpunit", "phpunit.xml", "phpunit.xml.dist"),
	async (p, q, c) => {
		const bin = await binary(p, "php");
		const entry = "vendor/bin/phpunit";
		if (!bin || !present(p, entry)) return;
		await input(p, entry);
		const args = [
			entry,
			"--do-not-cache-result",
			...(c ? ["--coverage-cobertura", output + "/cobertura.xml"] : []),
			...(await fileArg(p, q.file)),
		];
		return {
			bin,
			native: {
				steps: [{ phase: "test", bin, args }],
				inputs: [entry, "composer.json", "composer.lock", "phpunit.xml", "phpunit.xml.dist"],
				probes: [
					{ bin, args: [entry, "--version"], pattern: "PHPUnit 1[0-3]\\." },
					...(c ? [{ bin, args: ["-m"], pattern: "^(?:xdebug|pcov)\\s*$" }] : []),
				],
				env: { XDEBUG_MODE: c ? "coverage" : "off" },
				report: { format: "cobertura", file: "cobertura.xml" },
			},
		};
	},
	({ stdout }) => {
		const successful = /^OK \((\d+) tests?, \d+ assertions?\)/m.exec(stdout);
		if (successful) return counts(Number(successful[1]));
		const m = /^Tests: (\d+), Assertions: \d+, Skipped: (\d+)\./m.exec(stdout);
		return counts(Number(m?.[1]) - Number(m?.[2]), 0, Number(m?.[2]));
	},
);
export const ruby = native(
	"simplecov",
	"ruby",
	["ruby"],
	"Ruby 3–4, Bundler, locked SimpleCov and simplecov-lcov, Minitest file with DEVKIT_COVERAGE_FILE",
	[3, 4],
	(p) => present(p, "Gemfile.lock"),
	async (p, q, c) => {
		if (!q.file || !present(p, "Gemfile.lock")) return;
		const bin = await binary(p, "ruby");
		const lock = await input(p, "Gemfile.lock");
		if (!bin || (c && !lock.includes("simplecov-lcov"))) return;
		const args = ["-rbundler/setup", "-Itest", ...(await fileArg(p, q.file))];
		return {
			bin,
			native: {
				steps: [{ phase: "test", bin, args }],
				env: {
					BUNDLE_FROZEN: "true",
					BUNDLE_AUTO_INSTALL: "false",
					DEVKIT_COVERAGE_FILE: output + "/lcov.info",
					COVERAGE_DIR: output,
				},
				inputs: ["Gemfile", "Gemfile.lock", ".simplecov", q.file],
				report: { format: "lcov", file: "lcov.info" },
			},
		};
	},
	({ stdout }) => {
		const m = /^(\d+) runs?, \d+ assertions?, (\d+) failures?, (\d+) errors?, (\d+) skips?/m.exec(stdout);
		const failed = Number(m?.[2]) + Number(m?.[3]);
		return counts(Number(m?.[1]) - failed - Number(m?.[4]), failed, Number(m?.[4]));
	},
);
