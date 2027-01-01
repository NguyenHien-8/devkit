import { dlopen } from "bun:ffi";

// A parent PID cannot identify its descendants after the parent exits. Keep the
// job open until the command exits, even if an inherited pipe is still open.
export function windowsJob() {
	const api = dlopen("kernel32.dll", {
		CreateJobObjectW: { args: ["ptr", "ptr"], returns: "u64" },
		SetInformationJobObject: { args: ["u64", "u32", "ptr", "u32"], returns: "bool" },
		OpenProcess: { args: ["u32", "bool", "u32"], returns: "u64" },
		AssignProcessToJobObject: { args: ["u64", "u64"], returns: "bool" },
		WaitForSingleObject: { args: ["u64", "u32"], returns: "u32" },
		TerminateJobObject: { args: ["u64", "u32"], returns: "bool" },
		CloseHandle: { args: ["u64"], returns: "bool" },
	});
	const win = api.symbols;
	const job = win.CreateJobObjectW(null, null);
	if (!job) {
		api.close();
		throw new Error("Cannot create a Windows process job.");
	}
	// JOBOBJECT_EXTENDED_LIMIT_INFORMATION on 64-bit Windows. LimitFlags follows two LARGE_INTEGER values.
	const limits = new Uint32Array(144 / 4);
	limits[4] = 0x2000; // JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE
	if (!win.SetInformationJobObject(job, 9, limits, limits.byteLength)) {
		win.CloseHandle(job);
		api.close();
		throw new Error("Cannot enforce Windows job cleanup.");
	}
	return {
		attach(pid: number): "attached" | "exited" | "failed" {
			const handle = win.OpenProcess(0x100101, false, pid); // SYNCHRONIZE | PROCESS_SET_QUOTA | PROCESS_TERMINATE
			if (!handle) return "failed";
			try {
				if (win.AssignProcessToJobObject(job, handle)) return "attached";
				// A fast probe may exit before Bun publishes its exitCode. Only WAIT_OBJECT_0
				// on the same process handle confirms termination without a PID lookup or delay.
				return win.WaitForSingleObject(handle, 0) === 0 ? "exited" : "failed";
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
