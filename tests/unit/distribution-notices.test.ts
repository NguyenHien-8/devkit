import { expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { scannerNotice } from "../../engines/groma/plugins/scanners/notice-path.ts";
import { distributionNotices, noticeFiles } from "../../shared/distribution-notices.ts";

test("local compilation tolerates missing notices and packaging fails closed", () => {
	const temp = mkdtempSync(join(tmpdir(), "dk-notices-"));
	try {
		expect(distributionNotices(false, temp)).toBe("");
		expect(() => distributionNotices(true, temp)).toThrow("ENOENT");
		for (const invalid of ["", "*/", "</style>"]) {
			writeFileSync(join(temp, "LICENSE-Backlog.md"), invalid);
			expect(() => distributionNotices(true, temp)).toThrow("Invalid distribution notice");
		}
	} finally {
		rmSync(temp, { recursive: true, force: true });
	}
});

test("all core notices travel with the map and Geist stays in browser CSS", () => {
	const text = distributionNotices(true);
	for (const name of noticeFiles) expect(text).toContain(readFileSync(join(".github/license", name), "utf8").trim());
	const geist = readFileSync(".github/license/fonts/OFL.txt", "utf8").trim().replaceAll("\r\n", "\n");
	expect(readFileSync("src/app/web/styles/source.css", "utf8").replaceAll("\r\n", "\n")).toContain(geist);
});

test("scanner packaging refuses blank notices before copying", () => {
	const dir = mkdtempSync(join(tmpdir(), "dk-empty-"));
	try {
		const root = join(dir, "engines/groma/plugins/scanners/ada");
		const notices = join(dir, ".github/license/scanners/ada");
		mkdirSync(notices, { recursive: true });
		writeFileSync(join(notices, "THIRD-PARTY-NOTICES.txt"), "  \n");
		expect(() => scannerNotice(root)).toThrow("Empty scanner notice");
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
});

test("scanner packages resolve every tracked license from the central inventory", () => {
	const check = (id: string, name?: string) => {
		const source = scannerNotice(resolve("engines/groma/plugins/scanners", id), name);
		expect(source).toBe(resolve(".github/license/scanners", id, name ?? "THIRD-PARTY-NOTICES.txt"));
		expect(readFileSync(source, "utf8").trim()).toBeTruthy();
	};
	for (const id of ["ada", "blood", "cobol", "kotlin", "mojo", "nasm", "python", "scala", "swift"]) check(id);
	for (const language of ["mql5", "cpp", "c"]) check("mql5", "tree-sitter-" + language + ".LICENSE");
	check("swift", "SwiftSyntax.LICENSE");
	check("rust", "upstream-licenses.json");
});
