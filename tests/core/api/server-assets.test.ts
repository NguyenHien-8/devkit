import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import { mkdir, rename, symlink } from "node:fs/promises";
import { join } from "node:path";
import { DevKitServer } from "../../../src/app/api/index.ts";
import { FileSystem } from "../../../src/infrastructure/storage/operations.ts";
import { createFileSymlink, createUniqueTestDir, retry, safeCleanup } from "../support/test-utils.ts";

let TEST_DIR: string;
let filesystem: FileSystem;
let server: DevKitServer | null = null;
let serverPort = 0;

async function fetchWithTimeout(path: string, timeoutMs = 1000): Promise<Response> {
	const controller = new AbortController();
	const timeout = setTimeout(() => controller.abort(), timeoutMs);
	try {
		return await fetch(`http://127.0.0.1:${serverPort}${path}`, { signal: controller.signal });
	} finally {
		clearTimeout(timeout);
	}
}

describe("DevKitServer asset serving", () => {
	beforeEach(async () => {
		TEST_DIR = createUniqueTestDir("server-assets");
		filesystem = new FileSystem(TEST_DIR);
		await filesystem.ensureDevKitStructure();

		// ensure config so server starts cleanly
		await filesystem.saveConfig({
			projectName: "Server Assets",
			statuses: ["To Do", "In Progress", "Done"],
			labels: [],
			dateFormat: "YYYY-MM-DD",
			remoteOperations: false,
		});

		// create devkit/assets and nested dirs
		const devkitRoot = filesystem.devkitDir;
		const assetsDir = join(devkitRoot, "assets");
		await mkdir(join(assetsDir, "images"), { recursive: true });
		await mkdir(join(assetsDir, "docs"), { recursive: true });

		// write a small test asset and a text file
		await Bun.write(join(assetsDir, "images", "test.png"), "PNGTEST");
		await Bun.write(join(assetsDir, "docs", "readme.txt"), "Hello assets\n");

		server = new DevKitServer(TEST_DIR);
		await server.start(0, false);
		const port = server.getPort();
		expect(port).not.toBeNull();
		serverPort = port ?? 0;

		// wait for server to be reachable
		await retry(
			async () => {
				const res = await fetchWithTimeout("/api/status", 500);
				if (!res.ok) throw new Error("server not ready");
				return true;
			},
			10,
			50,
		);
	});

	afterEach(async () => {
		if (server) {
			await server.stop();
			server = null;
		}
		await safeCleanup(TEST_DIR);
	});

	it("serves existing image assets with appropriate Content-Type and body", async () => {
		const res = await fetchWithTimeout("/assets/images/test.png");
		expect(res.status).toBe(200);
		expect(res.headers.get("content-type")).toBe("image/png");
		expect(res.headers.get("cache-control")).toBeNull();
		const body = await res.text();
		expect(body).toBe("PNGTEST");
	});

	it("serves text files with text/plain Content-Type", async () => {
		const res = await fetchWithTimeout("/assets/docs/readme.txt");
		expect(res.status).toBe(200);
		expect(res.headers.get("content-type")).toBe("text/plain");
		const body = await res.text();
		expect(body).toBe("Hello assets\n");
	});

	it("checks real file, directory and root boundaries before serving assets", async () => {
		const root = filesystem.devkitDir;
		const assets = join(root, "assets");
		const outside = join(root, "assets-other");
		await mkdir(outside);
		await Bun.write(join(outside, "secret.txt"), "private data");
		await createFileSymlink(join(outside, "secret.txt"), join(assets, "escape.txt"));
		await createFileSymlink(join(assets, "missing.txt"), join(assets, "broken.txt"));
		await symlink(outside, join(assets, "nested"), "junction");
		for (const path of [
			"escape.txt",
			"nested/secret.txt",
			"broken.txt",
			"docs",
			"docs%5Creadme.txt",
			"docs/readme.txt%3Astream",
			"%00",
			"%FF",
		]) {
			const response = await fetchWithTimeout(`/assets/${path}`);
			expect(response.status).toBe(404);
			expect(await response.text()).not.toContain("private data");
		}
		await rename(assets, join(root, "old-assets"));
		await symlink(outside, assets, "junction");
		expect((await fetchWithTimeout("/assets/secret.txt")).status).toBe(404);
	});

	it("serves a linked asset inside the root with the target SVG protections", async () => {
		const assets = join(filesystem.devkitDir, "assets");
		const target = join(assets, "images", "safe.svg");
		await Bun.write(target, "<svg/>");
		await createFileSymlink(target, join(assets, "image.txt"));
		const response = await fetchWithTimeout("/assets/image.txt");
		expect(response.status).toBe(200);
		expect(response.headers.get("content-type")).toBe("image/svg+xml");
		expect(response.headers.get("content-security-policy")).toBe("sandbox");
		expect(response.headers.get("x-content-type-options")).toBe("nosniff");
		expect(await response.text()).toBe("<svg/>");
	});

	it("returns 404 for missing files", async () => {
		const res = await fetchWithTimeout("/assets/images/missing.png");
		expect(res.status).toBe(404);
	});

	it("rejects path traversal attempts with 404", async () => {
		// attempt to escape assets via ..
		const res = await fetchWithTimeout("/assets/../config.yml");
		expect(res.status).toBe(404);

		// encoded traversal
		const res2 = await fetchWithTimeout("/assets/%2e%2e/config.yml");
		expect(res2.status).toBe(404);
	});
});
