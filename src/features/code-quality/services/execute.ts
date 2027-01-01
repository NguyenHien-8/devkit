import type { Output } from "../domain/reports.ts";
import { windowsJob } from "./windows-job.ts";

export const defaultOutputBytes = 64 * 1024 * 1024;
export type OutputBudget = { remaining: number; exceeded?: boolean };
const drainMs = 1000;

// Darwin's process-group lookup and individual PID reclamation are separate
// observations. Snapshot only the owned group on cancellation, before SIGKILL.
// Never signal a PID from the snapshot (it could have been recycled).
function darwinMembers(group: number) {
	const ps = Bun.spawnSync(["/bin/ps", "-axo", "pid=,pgid="], {
		env: { LC_ALL: "C" },
		stdin: "ignore",
		timeout: drainMs,
	});
	if (ps.exitCode !== 0) throw new Error("Cannot observe the cancelled process group.");
	const pids: number[] = [];
	for (const row of ps.stdout.toString().trim().split("\n")) {
		const [pid, pgid] = row.trim().split(/\s+/).map(Number);
		if (pgid === group && pid && pid > 1 && pid !== group) pids.push(pid);
	}
	return pids;
}

function present(pid: number) {
	try {
		process.kill(pid, 0);
		return true;
	} catch (error) {
		if (error instanceof Error && "code" in error && error.code === "ESRCH") return false;
		throw error;
	}
}
export async function waitForGroupExit(pid: number, until: number, members: readonly number[] = [], probe = present) {
	// Darwin can deny signal zero during teardown. Only ESRCH proves absence.
	// Retry observation within the original drain deadline, never signal a saved PID.
	while (true) {
		try {
			if (!probe(-pid) && !members.some(probe)) return;
		} catch (error) {
			if (!(error instanceof Error && "code" in error && error.code === "EPERM")) throw error;
		}
		if (performance.now() >= until) throw new Error("Timed out waiting for the quality process group to exit.");
		await Bun.sleep(5);
	}
}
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
		let members: number[] = [];
		let snapshotFailed = false;
		let drainUntil = 0;
		let deadline: ReturnType<typeof setTimeout> | undefined;
		function closeStreams() {
			incomplete = true;
			for (const reader of [stdout, stderr]) void reader.cancel().catch(() => undefined);
		}
		function abort() {
			if (process.platform === "darwin" && !incomplete) {
				try {
					members = darwinMembers(child.pid);
				} catch {
					snapshotFailed = true;
				}
			}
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
				drainUntil = performance.now() + drainMs;
				deadline = setTimeout(closeStreams, drainMs);
			});
			if (signal.aborted) abort();
			const [exitCode, out, err] = await Promise.all([exit, read(stdout), read(stderr)]);
			if (snapshotFailed) throw new Error("Cannot verify process cleanup.");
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
			if (!job) await waitForGroupExit(child.pid, drainUntil || performance.now() + drainMs, members);
		}
	} finally {
		job?.close();
	}
}
