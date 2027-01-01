// Only touch the disposable publication copy, before uploading it to Pages.
import { lstatSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { manifestName, publicationManifest } from "../../shared/publication.ts";
import distribution from "./distribution.cjs";

const [mode, folder, revision, kind] = process.argv.slice(2);
if (!["stage", "verify"].includes(mode) || !["reviewer", "map", "comparison"].includes(kind)) {
	throw new Error("Expected stage|verify directory software-commit reviewer|map|comparison");
}
distribution.checkRevision(revision);
const link = `<link rel="license" href="${distribution.filename}">`;
function standalone(directory) {
	const entry = join(directory, "index.html");
	if (!lstatSync(directory).isDirectory() || !lstatSync(entry).isFile()) throw new Error("Invalid site entry");
	const html = readFileSync(entry, "utf8");
	if (mode === "stage") {
		if (!html.includes("</head>") || html.includes(link)) throw new Error("Expected a fresh exported site");
		distribution.distribute(mode, directory, revision);
		writeFileSync(entry, html.replace("</head>", `${link}</head>`));
	} else {
		if (!html.includes(link)) throw new Error("Missing notice link");
		distribution.distribute(mode, directory, revision);
	}
}
if (kind === "map") standalone(folder);
else {
	const map = join(folder, "architecture", "auto");
	if (kind === "comparison") standalone(map);
	else {
		const viewer = join(folder, "devkit");
		const manifest = join(viewer, manifestName);
		if (
			!lstatSync(manifest).isFile() ||
			JSON.stringify(await publicationManifest(viewer, revision)) !== readFileSync(manifest, "utf8")
		)
			throw new Error("Unexpected Browser inventory");
		standalone(map);
		standalone(viewer);
		if (mode === "stage") writeFileSync(manifest, JSON.stringify(await publicationManifest(viewer, revision)));
	}
}
