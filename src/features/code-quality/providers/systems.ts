import type { NativeStep } from "../domain/provider.ts";
import { binary, counts, fileArg, native, output, present } from "./native.ts";

export function python(pytest: boolean) {
	return native(
		pytest ? "pytest-cov" : "coverage-py",
		"python",
		["python"],
		"Python 3 with coverage.py 7" + (pytest ? " and pytest-cov 5–7" : " and unittest"),
		[3, 3],
		(p) =>
			present(p, "pyproject.toml", "requirements.txt", ".coveragerc", "pytest.ini") &&
			pytest === present(p, "pytest.ini", "conftest.py"),
		async (p, q, c) => {
			const bin = await binary(p, process.platform === "win32" ? "python" : "python3", [
				".venv/Scripts/python.exe",
				".venv/bin/python",
				"venv/Scripts/python.exe",
				"venv/bin/python",
			]);
			if (!bin) return;
			const files = await fileArg(p, q.file);
			const name = "coverage.json";
			const report = output + "/" + name;
			const steps: NativeStep[] = [
				{
					phase: "test",
					bin,
					args: [
						"-B",
						"-m",
						...(pytest
							? ["pytest", "-p", "no:cacheprovider", ...(c ? ["--cov", "--cov-report=json:" + report] : [])]
							: [...(c ? ["coverage", "run", "-m"] : []), "unittest", ...(files.length ? [] : ["discover"])]),
						...files,
					],
				},
			];
			if (c && !pytest) steps.push({ phase: "export", bin, args: ["-B", "-m", "coverage", "json", "-o", report] });
			return {
				bin,
				native: {
					steps,
					report: { format: "coverage.py", file: name },
					probes: [
						...(c ? [{ bin, args: ["-B", "-m", "coverage", "--version"], pattern: "Coverage.py.*version 7\\." }] : []),
						...(pytest
							? [
									{
										bin,
										args: ["-B", "-c", "from importlib.metadata import version; print(version('pytest-cov'))"],
										pattern: "^[5-7]\\.",
									},
								]
							: []),
					],
					env: {
						COVERAGE_FILE: output + "/.coverage",
						PIP_NO_INDEX: "1",
						PYTHONPATH: null,
						PYTHONDONTWRITEBYTECODE: "1",
						PYTEST_ADDOPTS: null,
					},
					inputs: [
						".coveragerc",
						"pytest.ini",
						"pyproject.toml",
						"setup.cfg",
						"requirements.txt",
						"uv.lock",
						"poetry.lock",
						"conftest.py",
					],
				},
			};
		},
		({ stdout, stderr }) => {
			const s = stdout + "\n" + stderr;
			if (pytest) {
				const end = s.trim().split("\n").at(-1) ?? "";
				const n = (k: string) => Number(new RegExp("(\\d+) " + k + "\\b").exec(end)?.[1] ?? 0);
				if (!/ in [\d.]+s/.test(end)) throw Error("Missing pytest result");
				return counts(n("passed"), n("failed") + n("errors?"), n("skipped"), n("xfailed"));
			}
			if ((stderr.match(/^Ran /gm) ?? []).length !== 1) throw Error("Missing unique unittest summary.");
			const m = /^Ran (\d+) tests? in [\d.]+s\s+OK(?: \(([^)]*)\))?\s*$/m.exec(stderr);
			if (!m) throw Error("Invalid unittest result.");
			const skip = Number(/skipped=(\d+)/.exec(m[2] ?? "")?.[1] ?? 0);
			const todo = Number(/expected failures=(\d+)/.exec(m[2] ?? "")?.[1] ?? 0);
			return counts(Number(m[1]) - skip - todo, 0, skip, todo);
		},
	);
}

export const rust = native(
	"cargo-llvm-cov",
	"cargo-llvm-cov",
	["rust"],
	"Installed cargo-llvm-cov 0.x, Cargo.lock, cached crates and matching llvm-tools-preview",
	[0, 0],
	(p) => present(p, "Cargo.toml"),
	async (p, q, c) => {
		if (q.file || !present(p, "Cargo.toml") || !present(p, "Cargo.lock")) return;
		const bin = await binary(p, "cargo-llvm-cov");
		const cargo = await binary(p, "cargo");
		if (!bin || !cargo) return;
		const args = c ? ["llvm-cov", "--frozen", "--lcov", "--output-path", output + "/lcov.info"] : ["test", "--frozen"];
		return {
			bin,
			native: {
				steps: [{ phase: "test", bin: c ? bin : cargo, args }],
				report: { file: "lcov.info", format: "lcov" },
				probes: [{ bin: cargo, args: ["--version"], pattern: "^cargo 1\\." }],
				env: {
					CARGO_NET_OFFLINE: "true",
					CARGO_LLVM_COV_TARGET_DIR: output + "/target",
					CARGO_TARGET_DIR: output + "/target",
					RUSTUP_AUTO_INSTALL: "0",
					CARGO_TERM_COLOR: "never",
				},
				inputs: ["Cargo.toml", "Cargo.lock", "rust-toolchain.toml", "rust-toolchain", ".cargo/config.toml", "build.rs"],
			},
		};
	},
	({ stdout, stderr }) => {
		const matches = [
			...(stdout + "\n" + stderr).matchAll(
				/^test result: (?:ok|FAILED)\. (\d+) passed; (\d+) failed; (\d+) ignored;/gm,
			),
		];
		const sum = (index: number) => matches.reduce((n, m) => n + Number(m[index]), 0);
		return counts(sum(1), sum(2), sum(3));
	},
	["llvm-cov", "--version"],
);

export function compiler(llvm: boolean) {
	return native(
		llvm ? "clang" : "gcc",
		llvm ? "clang" : "gcc",
		llvm ? ["c", "cpp", "objective-c", "objective-cpp"] : ["c", "cpp"],
		"Select one self-contained TAP test translation unit with --file and " +
			(llvm ? "Clang 14–23 + llvm-profdata/llvm-cov" : "GCC 10–16 + gcov/gcovr 8"),
		llvm ? [14, 23] : [10, 16],
		(p) => present(p, "CMakeLists.txt", "Makefile", "compile_commands.json"),
		async (p, q, c) => {
			if (!q.file || !/\.(?:c|cc|cpp|cxx|m|mm)$/.test(q.file) || (!llvm && /\.mm?$/.test(q.file))) return;
			const cpp = /\.(?:cpp|cc|cxx|mm)$/.test(q.file);
			const bin = await binary(p, llvm ? (cpp ? "clang++" : "clang") : cpp ? "g++" : "gcc");
			if (!bin) return;
			const exe = output + (process.platform === "win32" ? "/test.exe" : "/test");
			const raw = output + "/test.profraw";
			const merged = output + "/test.profdata";
			const file = output + "/lcov.info";
			const steps: NativeStep[] = [
				{
					phase: "build",
					bin,
					args: [
						...(c ? (llvm ? ["-fprofile-instr-generate", "-fcoverage-mapping"] : ["--coverage"]) : []),
						...(await fileArg(p, q.file)),
						"-o",
						exe,
					],
				},
				{ phase: "test", bin: exe, args: [], env: c && llvm ? { LLVM_PROFILE_FILE: raw } : undefined },
			];
			const probes = [];
			if (c) {
				const exporter = await binary(p, llvm ? "llvm-cov" : "gcovr");
				const support = await binary(p, llvm ? "llvm-profdata" : "gcov");
				if (!exporter || !support) return;
				probes.push(
					{ bin: exporter, args: ["--version"], pattern: llvm ? "LLVM version" : "gcovr 8\\." },
					{ bin: support, args: ["--version"], pattern: llvm ? "LLVM version" : "gcov" },
				);
				if (llvm) {
					steps.push(
						{ phase: "collect", bin: support, args: ["merge", "-sparse", raw, "-o", merged] },
						{
							phase: "export",
							bin: exporter,
							args: ["export", exe, "-instr-profile=" + merged, "-format=lcov"],
							stdoutReport: true,
						},
					);
				} else
					steps.push({
						phase: "export",
						bin: exporter,
						args: ["--gcov-executable", support, "--root", ".", "--lcov", file, output],
					});
			}
			return {
				bin,
				native: {
					steps,
					probes,
					inputs: [q.file, ".gcovr.cfg", "gcovr.cfg"],
					report: { format: "lcov", file: "lcov.info" },
				},
			};
		},
		({ stdout }) => {
			if ((stdout.match(/^1\.\./gm) ?? []).length !== 1 || /^(?:Bail out!|not ok\b)/m.test(stdout))
				throw Error("Failed or ambiguous TAP run.");
			const plan = /^1\.\.(\d+)\s*$/m.exec(stdout);
			const results = [...stdout.matchAll(/^(not ok|ok) (\d+)\b(.*)$/gm)];
			if (
				!plan ||
				results.length !== Number(plan[1]) ||
				results.some((r, i) => Number(r[2]) !== i + 1) ||
				/^Bail out!/m.test(stdout)
			)
				throw Error("Invalid TAP plan.");
			const failed = results.filter((m) => m[1] !== "ok").length;
			const ignored = results.filter((m) => /# (?:skip|todo)/i.test(m[3] ?? "")).length;
			return counts(results.length - failed - ignored, failed, ignored);
		},
	);
}
