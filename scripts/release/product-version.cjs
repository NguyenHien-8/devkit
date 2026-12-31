const { readFileSync, writeFileSync } = require("node:fs");

const versionPattern = /^(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)$/;
const enginePath = "engines/groma/package.json";

function productVersion(sync = false) {
	const { version } = JSON.parse(readFileSync("package.json", "utf8"));
	if (typeof version !== "string" || !versionPattern.test(version)) throw new Error("Invalid package.json version");
	const source = readFileSync(enginePath, "utf8");
	const engine = JSON.parse(source);
	if (engine.name !== "@devkit/architecture") throw new Error(`Unexpected package in ${enginePath}`);
	if (engine.version !== version) {
		if (!sync) throw new Error(`@devkit/architecture must match DevKit ${version}. Run bun run release:sync`);
		engine.version = version;
		writeFileSync(enginePath, `${JSON.stringify(engine, null, 2)}\n`);
	}
	return version;
}

if (require.main === module) console.log(productVersion(process.argv[2] === "--sync"));

module.exports = { productVersion, versionPattern };
