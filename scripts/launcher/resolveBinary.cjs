const { execFileSync } = require("node:child_process");
const { existsSync } = require("node:fs");
const { join } = require("node:path");

// A checkout builds its own executable. Installed launchers ship only scripts/launcher/.
const packageRoot = join(__dirname, "../..");
const isSourceCheckout = existsSync(join(packageRoot, "src", "app", "cli.ts"));

function resolveLauncherBinary() {
	if (!isSourceCheckout) return resolveBinaryPath();
	const binary = join(packageRoot, "dist", process.platform === "win32" ? "devkit.exe" : "devkit");
	if (!existsSync(binary)) throw new Error("Local DevKit binary not found.");
	return binary;
}

function getPackageName(platform = process.platform, arch = process.arch) {
	return `devkit-${platform === "win32" ? "windows" : platform}-${arch}`;
}

/**
 * Package names to try, in order. On macOS both darwin variants are candidates
 * because the OS can run whichever one is actually installed (natively or via
 * Rosetta 2). A Rosetta-translated process reports x64 while the hardware is
 * arm64, so under Rosetta the arm64 (hardware) package comes first.
 */
function getCandidatePackageNames(
	platform = process.platform,
	arch = process.arch,
	rosetta = isRosettaTranslated(platform),
) {
	if (platform !== "darwin" || (arch !== "arm64" && arch !== "x64")) {
		return [getPackageName(platform, arch)];
	}
	const primary = rosetta ? "arm64" : arch;
	return [getPackageName(platform, primary), getPackageName(platform, primary === "arm64" ? "x64" : "arm64")];
}

/**
 * True when the current process runs under Rosetta 2 translation on macOS.
 * stdio ignores the child's stdin and stderr so restricted shells, where sysctl
 * is not permitted, cannot leak "Operation not permitted" into our own stderr.
 */
function isRosettaTranslated(platform = process.platform, exec = execFileSync) {
	if (platform !== "darwin") return false;
	try {
		return (
			exec("/usr/sbin/sysctl", ["-in", "sysctl.proc_translated"], {
				encoding: "utf8",
				stdio: ["ignore", "pipe", "ignore"],
			}).trim() === "1"
		);
	} catch {
		return false;
	}
}

function resolveBinaryPath(platform = process.platform, arch = process.arch, resolver = require.resolve) {
	const binary = `devkit${platform === "win32" ? ".exe" : ""}`;
	let firstError;
	for (const packageName of getCandidatePackageNames(platform, arch)) {
		try {
			return resolver(`${packageName}/${binary}`);
		} catch (error) {
			firstError ??= error;
		}
	}
	throw firstError;
}

module.exports = {
	getPackageName,
	getCandidatePackageNames,
	isRosettaTranslated,
	isSourceCheckout,
	resolveLauncherBinary,
	resolveBinaryPath,
};
