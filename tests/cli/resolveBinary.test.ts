import { describe, expect, it } from "bun:test";

// eslint-disable-next-line @typescript-eslint/no-var-requires
const { resolveBinaryPath } = require("../../scripts/launcher/resolveBinary.cjs");

function resolverFor(available: string[]) {
	return (specifier: string) => {
		if (!available.includes(specifier)) {
			throw new Error(`Cannot find module '${specifier}'`);
		}
		return `/node_modules/${specifier}`;
	};
}

describe("resolveBinaryPath", () => {
	it("resolves the native package when it is installed", () => {
		const resolver = resolverFor(["devkit-darwin-arm64/devkit", "devkit-darwin-x64/devkit"]);
		expect(resolveBinaryPath("darwin", "arm64", resolver)).toBe("/node_modules/devkit-darwin-arm64/devkit");
	});

	it("falls back to darwin-x64 when arm64 Node only has the x64 package", () => {
		const resolver = resolverFor(["devkit-darwin-x64/devkit"]);
		expect(resolveBinaryPath("darwin", "arm64", resolver)).toBe("/node_modules/devkit-darwin-x64/devkit");
	});

	it("falls back to darwin-arm64 when Rosetta x64 Node only has the arm64 package", () => {
		const resolver = resolverFor(["devkit-darwin-arm64/devkit"]);
		expect(resolveBinaryPath("darwin", "x64", resolver)).toBe("/node_modules/devkit-darwin-arm64/devkit");
	});

	it("throws the original error when no darwin package is installed", () => {
		expect(() => resolveBinaryPath("darwin", "arm64", resolverFor([]))).toThrow(
			"Cannot find module 'devkit-darwin-arm64/devkit'",
		);
	});

	it("does not fall back across arches on linux", () => {
		const resolver = resolverFor(["devkit-linux-arm64/devkit"]);
		expect(() => resolveBinaryPath("linux", "x64", resolver)).toThrow("Cannot find module 'devkit-linux-x64/devkit'");
	});

	it("resolves the .exe binary on windows", () => {
		const resolver = resolverFor(["devkit-windows-x64/devkit.exe"]);
		expect(resolveBinaryPath("win32", "x64", resolver)).toBe("/node_modules/devkit-windows-x64/devkit.exe");
	});
});
