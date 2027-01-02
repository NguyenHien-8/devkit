import { readdir } from "node:fs/promises";
import { binary, counts, input, native, output, present } from "./native.ts";

export const go = native(
	"go",
	"go",
	["go"],
	"Go 1.20+ in a single go.mod package with cached dependencies",
	[1, 1],
	(p) => present(p, "go.mod"),
	async (p, q, c) => {
		if (q.file || !present(p, "go.mod")) return;
		const bin = await binary(p, "go");
		if (!bin) return;
		const module = /^module\s+"?([^"\s]+)"?/m.exec(await input(p, "go.mod"))?.[1];
		if (!module || module.includes("..")) return;
		const args = [
			"test",
			"-count=1",
			"-json",
			"-mod=readonly",
			...(c ? ["-covermode=count", "-coverprofile=" + output + "/cover.out"] : []),
			".",
		];
		return {
			bin,
			native: {
				steps: [{ phase: "test", bin, args }],
				probes: [{ bin, args: ["version"], pattern: "go1\\.[2-9][0-9]\\b" }],
				report: { format: "go", summaryMetric: "statements", file: "cover.out", prefix: module + "/" },
				inputs: ["go.mod", "go.sum", "go.work"],
				env: { GOFLAGS: null, GOPROXY: "off", GOSUMDB: "off", GOTOOLCHAIN: "local", GOWORK: "off", GOTELEMETRY: "off" },
			},
		};
	},
	({ stdout }) => {
		const finished = new Set<string>();
		const tests = new Map<string, string>();
		const ended = new Set<string>();
		for (const line of stdout.trim().split("\n")) {
			const { Package: pkg, Action: action, Test: name } = JSON.parse(line);
			if (typeof pkg !== "string" || !pkg || finished.has(pkg)) throw Error("Invalid Go package.");
			if (name) {
				const id = pkg + "\0" + name;
				if (action === "run") tests.set(id, "run");
				if (["pass", "fail", "skip"].includes(action)) {
					if (tests.get(id) !== "run" || ended.has(id)) throw Error("Incomplete Go test.");
					tests.set(id, action);
					ended.add(id);
				}
			} else if (action === "pass") finished.add(pkg);
			else if (action === "fail") throw Error("Failed package.");
		}
		if (
			finished.size !== 1 ||
			tests.size !== ended.size ||
			[...tests.keys()].some((id) => !finished.has(id.split("\0")[0] ?? ""))
		)
			throw Error("Missing Go results.");
		const n = (action: string) => [...tests.values()].filter((t) => t === action).length;
		return counts(n("pass"), n("fail"), n("skip"));
	},
	["version"],
	true,
);

export function jacoco(gradle: boolean) {
	const tool = gradle ? "gradle" : "mvn";
	const manifests = gradle ? ["build.gradle", "build.gradle.kts"] : ["pom.xml"];
	return native(
		gradle ? "gradle-jacoco" : "maven-jacoco",
		tool,
		["java", "kotlin"],
		(gradle ? "Gradle 8–9" : "Maven 3–4") + " with cached JaCoCo, XML to DEVKIT_COVERAGE_FILE and test totals",
		gradle ? [8, 9] : [3, 4],
		(p) => present(p, ...manifests),
		async (p, q, c) => {
			const manifest = manifests.find((name) => present(p, name));
			if (q.file || !manifest) return;
			const config = await input(p, manifest);
			if (!config.includes("DEVKIT_BUILD_DIR")) return;
			if (c && (!/jacoco/i.test(config) || !config.includes("DEVKIT_COVERAGE_FILE"))) return;
			const bin = await binary(p, tool);
			const java = await binary(p, "java");
			if (!bin || !java || /\.(cmd|bat)$/i.test(bin)) return;
			const args = gradle
				? [
						"--offline",
						"--no-daemon",
						"--console=plain",
						"--rerun-tasks",
						"-Porg.gradle.java.installations.auto-download=false",
						"test",
						...(c ? ["jacocoTestReport"] : []),
					]
				: ["--offline", "-B", "-Dstyle.color=never", "test", ...(c ? ["jacoco:report"] : [])];
			return {
				bin,
				native: {
					steps: [{ phase: "test", bin, args }],
					probes: [{ bin: java, args: ["-version"], pattern: "version .(?:1[1-9]|2\\d)\\." }],
					inputs: [manifest, "gradle.properties", "settings.gradle.kts", "gradle.lockfile", ".mvn/maven.config"],
					env: { DEVKIT_COVERAGE_FILE: output + "/jacoco.xml", DEVKIT_BUILD_DIR: output + "/build" },
					report: { format: "jacoco", file: "jacoco.xml", roots: ["src/main/java", "src/main/kotlin"] },
				},
			};
		},
		({ stdout }) => {
			const matches = [...stdout.matchAll(/Tests run: (\d+), Failures: (\d+), Errors: (\d+), Skipped: (\d+)\s*$/gm)];
			if (matches.length !== 1) throw Error("Require one aggregate test summary.");
			const m = matches[0];
			const failed = Number(m?.[2]) + Number(m?.[3]);
			const skipped = Number(m?.[4]);
			return counts(Number(m?.[1]) - failed - skipped, failed, skipped);
		},
	);
}
export const dotnet = native(
	"dotnet",
	"dotnet",
	["csharp"],
	".NET SDK 8–10 VSTest with restored Coverlet collector and a single target framework",
	[8, 10],
	(p) => present(p, "global.json", "obj/project.assets.json"),
	async (p, q, c) => {
		if (q.file) return;
		const files = (await readdir(p.root)).filter((name) => /^[\w.-]+\.csproj$/.test(name));
		const name = files[0];
		if (!name || files.length !== 1 || !present(p, "obj/project.assets.json")) return;
		if (c && !/coverlet\.collector/i.test(await input(p, name))) return;
		const bin = await binary(p, "dotnet");
		if (!bin) return;
		const args = [
			"test",
			"./" + name,
			"--no-restore",
			"--no-build",
			"--results-directory",
			output,
			...(c ? ["--collect:XPlat Code Coverage"] : []),
		];
		return {
			bin,
			native: {
				steps: [{ phase: "test", bin, args }],
				env: {
					DOTNET_CLI_UI_LANGUAGE: "en-US",
					DOTNET_CLI_TELEMETRY_OPTOUT: "1",
					DOTNET_CLI_WORKLOAD_UPDATE_NOTIFY_DISABLE: "true",
					DOTNET_NOLOGO: "1",
				},
				inputs: [name, "global.json", "obj/project.assets.json", "Directory.Build.props", "packages.lock.json"],
				report: { format: "cobertura", file: "coverage.cobertura.xml", attachment: true },
			},
		};
	},
	({ stdout }) => {
		const matches = [...stdout.matchAll(/Failed:\s*(\d+),\s*Passed:\s*(\d+),\s*Skipped:\s*(\d+),\s*Total:\s*(\d+)/g)];
		const m = matches[0];
		if (matches.length !== 1 || !m || Number(m[1]) + Number(m[2]) + Number(m[3]) !== Number(m[4]))
			throw Error("Require one VSTest result.");
		return counts(Number(m[2]), Number(m[1]), Number(m[3]));
	},
);
