import type { Output } from "../domain/reports.ts";
import { windowsJob } from "./windows-job.ts";

export const defaultOutputBytes = 64 * 1024 * 1024;
export type OutputBudget = { remaining: number; exceeded?: boolean };
export async function execute(
	cwd: string,
	command: string[],
	signal: AbortSignal,
	overrides: Record<string, string | null> = {},
	budget: OutputBudget = { remaining: defaultOutputBytes },
): Promise<Output> {
	signal.throwIfAborted();
	const env: NodeJS.ProcessEnv = { ...process.env, NO_COLOR: "1" };
	for (const [name, value] of Object.entries(overrides)) {
		if (value === null) delete env[name];
		else env[name] = value;
	}
	delete env.BIOME_BINARY;
	delete env.BIOME_CONFIG_PATH;
	delete env.DEVKIT_CWD;
	delete env.DEVKIT_SUPERPROJECT_ROOT;
	delete env.DEVKIT_ACTIVE_SUBPROJECT;
	delete env.DEVKIT_FORCE_PROJECT_ROOT;
	const job = process.platform === "win32" ? windowsJob() : undefined;
	try {
		const child = Bun.spawn(command, { cwd, env, stdin: "ignore", stdout: "pipe", stderr: "pipe", detached: !job });
		const attachment = job?.attach(child.pid);
		const stop = () => {
			if (job) {
				if (attachment === "attached" && job.stop()) return;
				if (attachment !== "exited" && child.exitCode === null) child.kill("SIGKILL");
			} else {
				try {
					process.kill(-child.pid, "SIGKILL");
				} catch {
					if (child.exitCode === null) child.kill("SIGKILL");
				}
			}
		};
		const stdout = child.stdout.getReader();
		const stderr = child.stderr.getReader();
		let incomplete = false;
		let deadline: ReturnType<typeof setTimeout> | undefined;
		function closeStreams() {
			incomplete = true;
			for (const reader of [stdout, stderr]) void reader.cancel().catch(() => undefined);
		}
		function abort() {
			stop();
			closeStreams();
		}
		async function read(reader: typeof stdout) {
			const decoder = new TextDecoder();
			let text = "";
			while (true) {
				const { done, value } = await reader.read();
				if (done) return text + decoder.decode();
				if (value.byteLength > budget.remaining) {
					text += decoder.decode(value.subarray(0, budget.remaining), { stream: true });
					budget.remaining = 0;
					budget.exceeded = true;
					abort();
					return text;
				}
				budget.remaining -= value.byteLength;
				text += decoder.decode(value, { stream: true });
			}
		}
		signal.addEventListener("abort", abort, { once: true });
		try {
			if (attachment === "failed" && child.exitCode === null)
				throw new Error("Cannot supervise the Windows process tree.");
			// Release ordinary descendants immediately, then bound the drain for a
			// writer which detached from that group but inherited a pipe.
			const exit = child.exited.finally(() => {
				stop();
				deadline = setTimeout(closeStreams, 1000);
			});
			const [exitCode, out, err] = await Promise.all([exit, read(stdout), read(stderr)]);
			return {
				exitCode,
				stdout: out,
				stderr: err,
				incomplete: incomplete || undefined,
				limitExceeded: budget.exceeded,
			};
		} finally {
			signal.removeEventListener("abort", abort);
			if (child.exitCode === null) {
				stop();
				await child.exited;
			}
			clearTimeout(deadline);
		}
	} finally {
		job?.close();
	}
}
