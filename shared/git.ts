/** Probe or initialize a checkout without forwarding command output to the UI. */
export async function gitSucceeded(cwd: string, args: string[]): Promise<boolean> {
	try {
		const child = Bun.spawn(["git", ...args], { cwd, stdin: "ignore", stdout: "ignore", stderr: "ignore" });
		return (await child.exited) === 0;
	} catch {
		return false;
	}
}
