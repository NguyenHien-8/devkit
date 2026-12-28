import { chmod } from "node:fs/promises";
import { relative } from "node:path";

// A Windows runner can still read a file after an ACL denial. Inject only the
// failed text read, keeping discovery, other files and the repair logic real.
export function denyReferenceRead(path: string) {
	const original = Bun.file;
	Bun.file = new Proxy(original, {
		apply(target, receiver, args) {
			const file = Reflect.apply(target, receiver, args);
			if (typeof args[0] === "string" && relative(path, args[0]) === "") {
				file.text = async () => {
					throw Object.assign(new Error("EACCES: permission denied"), { code: "EACCES", path });
				};
			}
			return file;
		},
	});
	return () => {
		Bun.file = original;
	};
}

export async function withUnreadableReference<T>(
	path: string,
	run: (bunArgs: string[]) => Promise<T>,
	preload?: string,
): Promise<T> {
	// The CLI runs in a separate process. Load the same fault there only.
	if (process.platform === "win32" && preload) {
		await Bun.write(
			preload,
			`import { denyReferenceRead } from ${JSON.stringify(import.meta.url)}; denyReferenceRead(${JSON.stringify(path)});`,
		);
		return run(["--preload", preload]);
	}
	const restore = process.platform === "win32" ? denyReferenceRead(path) : await denyWithMode(path);
	try {
		return await run([]);
	} finally {
		await restore();
	}
}

async function denyWithMode(path: string) {
	await chmod(path, 0o000);
	return () => chmod(path, 0o600);
}
