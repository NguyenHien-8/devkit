const { readFileSync } = require("node:fs");

const versionPattern = /^(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)$/;

// Only level-two headings outside fenced examples delimit releases.
function changelogSections(markdown) {
	const page = markdown.replaceAll("\r\n", "\n").replace(/<!--[\s\S]*?-->/g, "");
	if (page.includes("<!--")) throw new Error("Unclosed changelog comment");

	const sections = [];
	let fence;
	for (const line of page.split("\n")) {
		const marker = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(line);
		const heading = !fence && /^ {0,3}##[ \t]+(.*)$/.exec(line);
		if (heading) {
			sections.push({ heading: heading[1].trim(), lines: [] });
			continue;
		}
		if (marker) {
			if (!fence) fence = marker[1];
			else if (marker[1].startsWith(fence) && !marker[2].trim()) fence = undefined;
		}
		sections.at(-1)?.lines.push(line);
	}
	if (fence) throw new Error("Unclosed changelog code fence");
	return sections;
}

function releaseNotes(tag, version, markdown) {
	if (typeof version !== "string" || !versionPattern.test(version) || tag !== `v${version}`)
		throw new Error("Release tag must match package.json version");

	const matches = [];
	for (const { heading, lines } of changelogSections(markdown)) {
		if (heading === "Unreleased") continue;
		const match = /^v(\S+) - (\d{4}-\d{2}-\d{2})$/.exec(heading);
		if (!match || !versionPattern.test(match[1]) || !match[1].startsWith(`${version.split(".")[0]}.`))
			throw new Error(`Invalid major changelog heading: ${heading}`);
		const date = new Date(match[2]);
		if (Number.isNaN(date.valueOf()) || date.toISOString().slice(0, 10) !== match[2])
			throw new Error(`Invalid release date: ${heading}`);
		if (match[1] === version) matches.push(lines.join("\n").trim());
	}
	if (matches.length !== 1) throw new Error(`Expected exactly one changelog section for ${tag}`);
	const notes = matches[0];
	if (!notes.replace(/^ {0,3}#+.*$/gm, "").trim()) throw new Error(`Empty release notes for ${tag}`);
	return notes;
}

if (require.main === module) {
	const { version } = JSON.parse(readFileSync("package.json", "utf8"));
	if (typeof version !== "string" || !versionPattern.test(version)) throw new Error("Invalid package.json version");
	const file = `docs/changelogs/CHANGELOG_V${version.split(".")[0]}.md`;
	process.stdout.write(releaseNotes(process.argv[2], version, readFileSync(file, "utf8")));
}

module.exports = { releaseNotes };
