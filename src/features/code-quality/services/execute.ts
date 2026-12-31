import { join } from "node:path";
import type { Output } from "../domain/reports.ts";

export async function execute(cwd: string, command: string[], signal: AbortSignal): Promise<Output> {
	signal.throwIfAborted();
	const windows = process.platform === "win32";
	const env: NodeJS.ProcessEnv = { ...process.env, NO_COLOR: "1" };
	delete env.BIOME_BINARY;
	delete env.BIOME_CONFIG_PATH;
	delete env.DEVKIT_CWD;
	delete env.DEVKIT_SUPERPROJECT_ROOT;
	delete env.DEVKIT_ACTIVE_SUBPROJECT;
	delete env.DEVKIT_FORCE_PROJECT_ROOT;
	const child = Bun.spawn(command, { cwd, env, stdin: "ignore", stdout: "pipe", stderr: "pipe", detached: !windows });
	function stop() {
		if (child.exitCode !== null) return;
		try {
			if (!windows) return process.kill(-child.pid, "SIGKILL");
			const kill = Bun.spawnSync(
				[
					join(process.env.SystemRoot ?? "C:\\Windows", "System32", "taskkill.exe"),
					"/PID",
					String(child.pid),
					"/T",
					"/F",
				],
				{ stdout: "ignore", stderr: "ignore" },
			);
			if (kill.exitCode === 0) return;
		} catch {
			/* Fall back to the child if process groups are unavailable. */
		}
		child.kill("SIGKILL");
	}
	signal.addEventListener("abort", stop, { once: true });
	try {
		const [exitCode, stdout, stderr] = await Promise.all([
			child.exited,
			new Response(child.stdout).text(),
			new Response(child.stderr).text(),
		]);
		return { exitCode, stdout, stderr };
	} finally {
		signal.removeEventListener("abort", stop);
	}
}
