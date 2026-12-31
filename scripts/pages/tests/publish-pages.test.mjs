import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import { publicationManifest, validateMap } from "../../../shared/publication.ts";
import { storeSite } from "../publish-pages.mjs";

test("publishes DevKit and PR previews without replacing other Pages paths", async (t) => {
	const directory = mkdtempSync(join(tmpdir(), "devkit-pages-test-"));
	t.after(() => rmSync(directory, { recursive: true, force: true }));
	const origin = join(directory, "origin.git");
	const source = join(directory, "source");
	const git = (cwd, ...args) =>
		execFileSync("git", args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
	const file = (root, path, content) => {
		const segments = path.split("/");
		mkdirSync(join(root, ...segments.slice(0, -1)), { recursive: true });
		writeFileSync(join(root, ...segments), content);
	};
	mkdirSync(source);
	git(directory, "init", "--bare", origin);
	git(source, "init", "-b", "main");
	git(source, "config", "user.name", "Pages test");
	git(source, "config", "user.email", "pages-test@example.invalid");
	git(source, "-c", "commit.gpgSign=false", "commit", "--allow-empty", "-m", "Fixture main");
	git(source, "push", origin, "main");
	const revision = git(source, "rev-parse", "HEAD");

	// Simulate the previous publisher's branch, including a different PR preview.
	git(source, "checkout", "-b", "groma-previews");
	file(source, ".groma-previews", "Groma PR previews\n");
	file(source, "architecture/auto/obsolete.html", "obsolete");
	file(source, "comparison/pr-6/auto/index.html", "keep this preview");
	git(source, "add", ".");
	git(source, "-c", "commit.gpgSign=false", "commit", "-m", "Fixture Pages");
	git(source, "push", origin, "groma-previews");

	const repo = "example/devkit";
	const server = "https://example.invalid";
	const gitConfig = join(directory, "gitconfig");
	writeFileSync(gitConfig, "");
	const env = {
		...Object.fromEntries(Object.entries(process.env).filter(([key]) => !/^git_/i.test(key))),
		GIT_CONFIG_GLOBAL: gitConfig,
		GIT_CONFIG_NOSYSTEM: "1",
		GIT_CONFIG_COUNT: "2",
		GIT_CONFIG_KEY_0: `url.${pathToFileURL(origin).href}.insteadOf`,
		GIT_CONFIG_VALUE_0: `${server}/${repo}.git`,
		GIT_CONFIG_KEY_1: "commit.gpgSign",
		GIT_CONFIG_VALUE_1: "false",
		RUNNER_TEMP: directory,
		GITHUB_OUTPUT: join(directory, "output"),
		PAGES_ARTIFACT: join(directory, "site"),
	};
	const context = { server, repo, token: "fixture", revision, preview: false };
	const world = JSON.stringify({
		revision: { id: revision },
		delivery: { kind: "published", views: [{ payload: { revision: { id: revision } } }] },
	});
	const map = `<script id="world">${world}</script>`;
	file(env.PAGES_ARTIFACT, "architecture/auto/index.html", map);
	file(
		env.PAGES_ARTIFACT,
		"architecture/auto/snapshot.js",
		`globalThis.dispatchEvent(new CustomEvent("groma:published", { detail: ${world} }));`,
	);
	file(env.PAGES_ARTIFACT, "architecture/auto/render.js", "renderer");
	file(env.PAGES_ARTIFACT, "architecture/auto/version.js", "version");
	const { digest } = validateMap(join(env.PAGES_ARTIFACT, "architecture/auto"), revision);
	const board = `<script src="./app.js"></script><script id="devkit-snapshot">${JSON.stringify({ revision, workspace: { projects: [] }, architectureMap: "../architecture/auto/", architectureDigest: digest })}</script>`;
	file(env.PAGES_ARTIFACT, "devkit/index.html", board);
	file(env.PAGES_ARTIFACT, "devkit/app.js", "application");
	const reviewer = join(env.PAGES_ARTIFACT, "devkit");
	file(reviewer, "publication.json", JSON.stringify(await publicationManifest(reviewer, revision)));
	file(reviewer, "app.js", "stale");
	await assert.rejects(() => storeSite(env, context), /inconsistent/);
	file(reviewer, "app.js", "application");
	file(env.PAGES_ARTIFACT, "architecture/auto/index.html", map.replace(revision, "1".repeat(40)));
	await assert.rejects(() => storeSite(env, context), /mismatch/);
	file(env.PAGES_ARTIFACT, "architecture/auto/index.html", map);

	await storeSite(env, { ...context, revision: "0".repeat(40) });
	assert.equal(existsSync(env.GITHUB_OUTPUT), false);
	await storeSite(env, context);
	const published = readFileSync(env.GITHUB_OUTPUT, "utf8").trim().slice("site=".length);
	assert.equal(existsSync(join(published, ".git")), false);
	assert.equal(git(origin, "show", "groma-previews:.groma-previews"), "DevKit Pages");

	file(env.PAGES_ARTIFACT, "architecture/auto/index.html", "comparison");
	file(
		env.PAGES_ARTIFACT,
		"architecture/auto/snapshot.js",
		`globalThis.dispatchEvent(new CustomEvent("groma:published", { detail: ${JSON.stringify({
			revision: { id: revision },
			comparison: {
				from: { id: "0".repeat(40) },
				components: { sample: { status: "added" } },
				relationships: {},
			},
		})} }));\n`,
	);
	const preview = { ...context, preview: true, number: "7" };
	const oldTip = git(origin, "rev-parse", "groma-previews");
	await storeSite(env, preview, () => false);
	assert.equal(git(origin, "rev-parse", "groma-previews"), oldTip);
	await storeSite(env, preview, () => true);
	assert.equal(git(origin, "show", "groma-previews:devkit/index.html"), board);
	assert.equal(git(origin, "show", "groma-previews:architecture/auto/index.html"), map);
	assert.equal(git(origin, "show", "groma-previews:comparison/pr-6/auto/index.html"), "keep this preview");
	assert.equal(git(origin, "show", "groma-previews:comparison/pr-7/auto/index.html"), "comparison");
	assert.equal(
		git(origin, "ls-tree", "-r", "--name-only", "groma-previews", "--", "architecture/auto/obsolete.html"),
		"",
	);
});
