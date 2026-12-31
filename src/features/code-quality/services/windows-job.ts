import { dlopen } from "bun:ffi";

// A parent PID cannot identify its descendants after the parent exits. Keep the
// job open until the command exits, even if an inherited pipe is still open.
export function windowsJob() {
	const api = dlopen("kernel32.dll", {
		CreateJobObjectW: { args: ["ptr", "ptr"], returns: "u64" },
		OpenProcess: { args: ["u32", "bool", "u32"], returns: "u64" },
		AssignProcessToJobObject: { args: ["u64", "u64"], returns: "bool" },
		TerminateJobObject: { args: ["u64", "u32"], returns: "bool" },
		CloseHandle: { args: ["u64"], returns: "bool" },
	});
	const win = api.symbols;
	const job = win.CreateJobObjectW(null, null);
	if (!job) {
		api.close();
		throw new Error("Cannot create a Windows process job.");
	}
	return {
		attach(pid: number) {
			const handle = win.OpenProcess(0x101, false, pid); // PROCESS_SET_QUOTA | PROCESS_TERMINATE
			if (!handle) return false;
			try {
				return win.AssignProcessToJobObject(job, handle);
			} finally {
				win.CloseHandle(handle);
			}
		},
		stop() {
			return win.TerminateJobObject(job, 1);
		},
		close() {
			win.CloseHandle(job);
			api.close();
		},
	};
}
