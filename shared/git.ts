import { existsSync } from "node:fs";
import { join } from "node:path";

// The standard Git for Windows launcher starts another process for every query.
// Use its adjacent binary for local plumbing only. Respect custom PATH entries,
// and leave operations needing the launcher's shell, hooks or credentials alone.
export function localGit(): string {
	if (process.platform !== "win32" || !process.env.ProgramFiles) return "git";
	const installation = join(process.env.ProgramFiles, "Git");
	const launcher = Bun.which("git");
	if (launcher?.toLowerCase() !== join(installation, "cmd", "git.exe").toLowerCase()) return "git";
	const executable = join(installation, "mingw64", "bin", "git.exe");
	return existsSync(executable) ? executable : "git";
}

/** Probe or initialize a checkout without forwarding command output to the UI. */
export async function gitSucceeded(cwd: string, args: string[]): Promise<boolean> {
	try {
		const executable = args[0] === "rev-parse" ? localGit() : "git";
		const child = Bun.spawn([executable, ...args], { cwd, stdin: "ignore", stdout: "ignore", stderr: "ignore" });
		return (await child.exited) === 0;
	} catch {
		return false;
	}
}
