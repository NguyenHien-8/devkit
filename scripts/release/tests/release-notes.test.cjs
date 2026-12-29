const assert = require("node:assert/strict");
const { test } = require("node:test");
const { releaseNotes } = require("../release-notes.cjs");

const heading = "## v1.2.0 - 2026-12-29";
const select = (text) => releaseNotes("v1.2.0", "1.2.0", text);

test("returns just the requested release, preserving Markdown", () => {
	const notes = "### Added\n\n- New [guide](https://example.com) with Unicode ✓";
	const page = ["# History", "## Unreleased", "Later", heading, notes, "## v1.1.0 - 2026-01-01", "Earlier"].join(
		"\n\n",
	);
	assert.equal(select(`${heading}\n${notes}\n  ## Unreleased\nLater`), notes);
	const example = `~~~md\n${heading}\nExample\n~~~~`;
	assert.equal(select(`${heading}\n${notes}\n${example}`), `${notes}\n${example}`);
	assert.equal(select(page.replaceAll("\n", "\r\n")), notes);
});
test("rejects mismatched tags, malformed versions and wrong majors", () => {
	for (const tag of ["main", "1.2.0", "v1.2.1", "v1.2.0-rc.1"])
		assert.throws(() => releaseNotes(tag, "1.2.0", `${heading}\nBody`), /tag/);
	assert.throws(() => releaseNotes("v01.2.0", "01.2.0", `${heading}\nBody`), /tag/);
	assert.throws(() => select("## v2.0.0 - 2026-10-01\nBody"), /heading/);
});
test("rejects absent, duplicate, empty and malformed release entries", () => {
	for (const text of [
		"## Unreleased\nLater",
		heading,
		`${heading}\nBody\n   ${heading}\nOther`,
		`<!--\n${heading}\nHidden\n-->`,
		`~~~md\n${heading}\nExample\n~~~`,
		`~~~md\n${heading}\nExample\n~~~~`,
		`~~~md\n${heading}\nExample`,
		`${heading}\n  ### Fixed`,
		`${heading}\n### Fixed\n<!-- pending -->`,
		`${heading}\nBody\n${heading}\nOther`,
		`${heading.replace("12-29", "02-30")}\nBody`,
		`${heading}\nBody\n## v1.2.0\nOther`,
	])
		assert.throws(() => select(text));
});
