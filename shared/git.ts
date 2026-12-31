import { existsSync } from "node:fs";
import { join } from "node:path";

export const readOnlyGitEnvironment = {
	GIT_OPTIONAL_LOCKS: "0",
	GIT_NO_LAZY_FETCH: "1",
	GIT_ALLOW_PROTOCOL: "",
} as const;

// A worktree scan can run hundreds of queries. Cache only the standard installation,
// never a custom command, a missing executable or the result of a Git query.
let windowsGit: { search: string; executable: string } | undefined;

// The standard Git for Windows launcher starts another process for every query.
// Use its adjacent binary for local plumbing only. Respect custom PATH entries,
// and leave operations needing the launcher's shell, hooks or credentials alone.
export function localGit(): string {
	if (process.platform !== "win32" || !process.env.ProgramFiles) return "git";
	const search = JSON.stringify([process.env.ProgramFiles, process.env.PATH, process.env.PATHEXT, process.cwd()]);
	if (windowsGit?.search === search && existsSync(windowsGit.executable)) return windowsGit.executable;
	windowsGit = undefined;
	const installation = join(process.env.ProgramFiles, "Git");
	const executable = join(installation, "mingw64", "bin", "git.exe");
	const selected = Bun.which("git", { PATH: process.env.PATH })?.toLowerCase();
	const launcher = join(installation, "cmd", "git.exe");
	if (selected !== launcher.toLowerCase() && selected !== executable.toLowerCase()) return "git";
	if (!existsSync(executable)) return "git";
	windowsGit = { search, executable };
	return executable;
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
