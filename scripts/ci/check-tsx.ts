import { execFileSync } from "node:child_process";

const report = process.argv.includes("--report");
const base = process.env.DEVKIT_TSX_BASE || "HEAD";

function paths(command: string, ...args: string[]) {
	return execFileSync("git", [command, "-z", ...args, "--", "src", "tests"], { encoding: "utf8" })
		.split("\0")
		.filter((file) => file.endsWith(".tsx"));
}

// A rename into scope is a new file. Compare the working tree, including staged edits.
const files = new Set([
	...(report || /^0+$/.test(base)
		? paths("ls-files", "--cached")
		: paths("diff", "--name-only", "--no-renames", "--diff-filter=ACMT", "--end-of-options", base)),
	...paths("ls-files", "--others", "--exclude-standard"),
]);
console.log(`Biome: ${files.size} ${report ? "total" : "new or changed"} TSX files`);
if (files.size) {
	const options = report ? ["--reporter=summary", "--max-diagnostics=none"] : [];
	const result = Bun.spawnSync(["biome", "check", ...options, ...files], { stdout: "inherit", stderr: "inherit" });
	process.exit(result.exitCode);
}
