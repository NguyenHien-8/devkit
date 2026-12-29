#!/usr/bin/env node

const { spawn } = require("node:child_process");
const { constants: osConstants } = require("node:os");
const {
	getCandidatePackageNames,
	isRosettaTranslated,
	isSourceCheckout,
	resolveLauncherBinary,
} = require("./resolveBinary.cjs");

function printInstallHelp() {
	if (isSourceCheckout) {
		console.error("Run bun run build to create the local DevKit executable.");
		return;
	}
	console.error(`Detected: ${process.platform}-${process.arch} (Node ${process.version})`);
	if (process.platform === "darwin") {
		const rosetta = isRosettaTranslated();
		console.error(`Rosetta translation: ${rosetta ? "yes" : "no"}`);
		if (rosetta) {
			console.error(
				"Your Node/Bun runs as x64 under Rosetta on an Apple Silicon Mac, so the wrong CPU variant may have been installed.",
			);
		}
	}
	console.error(
		"Download the DevKit executable for your platform from https://github.com/NguyenHien-8/devkit/releases",
	);
}

/**
 * Spawn/exec failures that indicate a missing or wrong-architecture binary.
 * macOS reports a wrong-arch Mach-O as EBADARCH (errno 86), which libuv has no
 * name for, so it surfaces as errno -86 ("Unknown system error -86").
 */
function isBinaryInstallError(error) {
	return error?.errno === -86 || error?.code === "EBADARCH" || error?.code === "ENOEXEC" || error?.code === "ENOENT";
}

function isArchitectureSignal(signal) {
	return signal === "SIGILL" || signal === "SIGTRAP";
}

function getSignalExitCode(signal) {
	const signalNumber = osConstants.signals[signal];
	return signalNumber ? 128 + signalNumber : 1;
}

function handleSpawnError(binaryPath, error) {
	if (isBinaryInstallError(error)) {
		console.error(`Cannot execute ${binaryPath} (${error.code ?? error.errno}).`);
		console.error("The binary is missing or was built for a different CPU architecture.");
		printInstallHelp();
	} else {
		console.error("Failed to start devkit:", error);
	}
	process.exit(1);
}

function main() {
	let binaryPath;
	try {
		binaryPath = resolveLauncherBinary();
	} catch (error) {
		if (isSourceCheckout) {
			console.error(error.message);
		} else {
			console.error(`Binary package not installed for ${process.platform}-${process.arch}.`);
			console.error(`Tried packages: ${getCandidatePackageNames().join(", ")}`);
		}
		printInstallHelp();
		process.exit(1);
	}

	// Clean up unexpected args some global shims pass (e.g. bun) like the binary path itself
	const rawArgs = process.argv.slice(2);
	const cleanedArgs = rawArgs.filter((arg) => {
		if (arg === binaryPath) return false;
		// Filter any accidental deep path to our platform package binary
		try {
			const pattern = /node_modules[/\\]devkit-(darwin|linux|windows)-[^/\\]+[/\\]devkit(\.exe)?$/i;
			return !pattern.test(arg);
		} catch {
			return true;
		}
	});

	let child;

	// Stay alive until the binary exits, so a signal sent to the launcher's PID does not leave it running.
	// Ctrl+C already reaches the binary from the terminal, so SIGINT is waited out instead of sent twice.
	// Register before spawn: a signal can arrive as soon as the binary starts. Node runs these handlers only
	// after main() returns, so `child` is set by then.
	if (process.platform !== "win32") {
		process.on("SIGINT", () => {});
		for (const signal of ["SIGTERM", "SIGHUP", "SIGQUIT"]) {
			process.on(signal, () => child.kill(signal));
		}
	}

	// Spawn failures can surface as a synchronous throw (e.g. ENOEXEC) or as an 'error' event
	try {
		child = spawn(binaryPath, cleanedArgs, {
			stdio: "inherit",
			windowsHide: true,
			// Internal: lets a watch end when the process that started this launcher ends.
			env: { ...process.env, DEVKIT_LAUNCHER: `${process.pid}:${process.ppid}` },
		});
	} catch (error) {
		handleSpawnError(binaryPath, error);
		return;
	}

	child.on("exit", (code, signal) => {
		if (isArchitectureSignal(signal)) {
			// Typical symptom of running a binary built for the other CPU architecture
			console.error(`\ndevkit crashed with ${signal} (illegal instruction): ${binaryPath}`);
			console.error("The installed binary was likely built for a different CPU architecture.");
			printInstallHelp();
			process.exit(1);
		}
		if (signal) {
			process.exit(getSignalExitCode(signal));
		}
		process.exit(code ?? 1);
	});

	child.on("error", (error) => handleSpawnError(binaryPath, error));
}

if (require.main === module) main();

module.exports = { getSignalExitCode, isArchitectureSignal, isBinaryInstallError };
